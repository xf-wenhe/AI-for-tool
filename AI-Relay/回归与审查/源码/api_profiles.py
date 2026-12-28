"""Explicit, memory-only direct API profiles. Never imports a user's credential store."""
import json
import re
import time
import uuid
from urllib import error, parse, request
from providers import Provider, DEFAULT, MODEL, NoRedirect, auth_headers

FORMATS = {
    'openai_responses': ('OpenAI Responses', 'https://api.openai.com/v1'),
    'openai_chat': ('OpenAI Chat Completions', 'https://api.openai.com/v1'),
    'anthropic': ('Anthropic Messages', 'https://api.anthropic.com/v1'),
    'gemini_native': ('Gemini 原生 generateContent', 'https://generativelanguage.googleapis.com/v1beta'),
}
_KNOWN = {
    ('openai_responses','gpt-5.1'): ('none','low','medium','high'),
    ('openai_chat','gpt-5.1'): ('none','low','medium','high'),
    ('openai_responses','gpt-5.2'): ('none','low','medium','high','xhigh'),
    ('openai_chat','gpt-5.2'): ('none','low','medium','high','xhigh'),
    ('gemini_native','gemini-3-pro-preview'): ('low','high'),
    ('gemini_native','gemini-3-flash-preview'): ('minimal','low','medium','high'),
}
_LEVELS = {
    'openai_responses': ('none','minimal','low','medium','high','xhigh','max'),
    'openai_chat': ('none','minimal','low','medium','high','xhigh','max'),
    'anthropic': ('low','medium','high','xhigh','max'),
    'gemini_native': ('minimal','low','medium','high'),
}

def endpoint(api, url):
    if api not in FORMATS or not isinstance(url,str) or len(url)>2048 or not url.isascii():
        raise ValueError('请输入有效的 API 基础地址。')
    if any(ord(c)<=32 or ord(c)==127 for c in url) or any(c in url for c in '\\@?#%'):
        raise ValueError('基础地址不能含账号、参数、转义字符或空格。')
    try:
        u=parse.urlsplit(url)
        host=u.hostname
        port=u.port
    except ValueError:
        raise ValueError('基础地址格式不正确。') from None
    if not host or port==0 or (not re.fullmatch(r'[a-z0-9.-]+',host) and host!='::1' and ':' not in host):
        raise ValueError('请检查服务器名称或端口。')
    if u.scheme!='https' and not (u.scheme=='http' and host in ('127.0.0.1','::1','localhost')):
        raise ValueError('远程地址必须用 HTTPS；HTTP 仅允许本机回环。')
    path=u.path.rstrip('/')
    if '//' in path or any(part in ('.','..') for part in path.split('/')) or not re.fullmatch(r'[/A-Za-z0-9._~-]*',path):
        raise ValueError('基础地址的路径无效。')
    if path.endswith(('/responses','/chat/completions','/messages','/models',':generateContent')):
        raise ValueError('请填写基础地址，不要填写具体请求接口。')
    if not path:path='/v1beta' if api=='gemini_native' else '/v1'
    if api=='anthropic' and not path.endswith('/v1'):path+='/v1'
    if api=='gemini_native' and not path.endswith(('/v1','/v1beta','/v1alpha')):path+='/v1beta'
    return parse.urlunsplit((u.scheme,u.netloc,path,'',''))

def public_levels(api,url,model):
    try:official=endpoint(api,url)==FORMATS[api][1]
    except ValueError:official=False
    if api=='anthropic':
        try:deepseek=parse.urlsplit(endpoint(api,url)).hostname=='api.deepseek.com'
        except ValueError:deepseek=False
        if deepseek:return (DEFAULT,'low','medium','high','max')
    return (DEFAULT,*(_KNOWN.get((api,model),()) if official else ()))

def protocol_levels(api):
    return (DEFAULT,*_LEVELS[api])

class ModelList(dict):
    def __init__(self):
        super().__init__()
        self.declared=set()


def checked_model(api, value):
    name=value.strip() if isinstance(value,str) else ''
    if api=='gemini_native':name=name.removeprefix('models/')
    if (not MODEL.fullmatch(name) or any(s in ('.','..','') for s in name.split('/'))
            or (api=='gemini_native' and not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._+-]{0,150}',name))):
        raise ValueError('请输入有效的模型 ID。')
    return name

class SessionProvider(Provider):
    # Not a dataclass field: an exported provider, repr or vars never contains the API key.
    __slots__=('_secret','manual_model','client_product')
    def __init__(self,api,url,key,models=None,auth='auto',uid=None):
        base=endpoint(api,url)
        if not isinstance(key,str) or not re.fullmatch(r'[\x21-\x7e]{1,4096}',key):
            raise ValueError('请填写有效的 API Key，不能含空格或换行。')
        if key in base:raise ValueError('不要在地址中放入 API Key。')
        uid=uid or uuid.uuid4().hex
        if auth=='auto':
            auth='key' if api=='anthropic' and parse.urlsplit(base).hostname=='api.anthropic.com' else 'bearer'
        if auth not in ('key','bearer'):raise ValueError('鉴权方式无效')
        super().__init__(f'{FORMATS[api][0]} · {parse.urlsplit(base).netloc} · {uid[:6]}',
                         api,base,dict(models or {}),('manual-session',uid),auth)
        object.__setattr__(self,'_secret',key)
        object.__setattr__(self,'client_product','')
        object.__setattr__(self,'manual_model',None)

    def levels(self,model):
        if model in self.models:return self.models[model]
        # Published exact IDs only, and only on the official origin. A custom
        # gateway's aliases may behave differently; trust a per-model declaration instead.
        return public_levels(self.api,self.url,model)

    def specify_effort(self,model,effort):
        model=checked_model(self.api,model)
        if self.key() in model or effort not in _LEVELS[self.api]:raise ValueError('手动参数不适用于该协议。')
        self.models[model]=(DEFAULT,effort)
        object.__setattr__(self,'manual_model',model)

    def forget(self):
        object.__setattr__(self,'_secret','')

    def key(self):
        if not self._secret:raise ValueError('此会话密钥已清除，请重新配置。')
        return self._secret

    def read(self,url,body=None,cancel=None,same_origin_catalog=False):
        # Callers append a fixed route or an encoded pagination cursor. Never accept
        # a redirect, provider-supplied URL, system proxy or netrc credentials.
        if url.startswith(self.url+'/'):
            pass
        elif same_origin_catalog and body is None and _same_origin_catalog(self.url,url):
            pass
        else:
            raise ValueError('请求地址不属于此 API 线路。')
        def guard():
            if cancel and cancel.is_set():raise RuntimeError('已取消；已发出的请求无法撤回。')
            if time.monotonic()>deadline:raise TimeoutError
        timeout=300 if body is not None else 15
        deadline=time.monotonic()+timeout
        guard()
        key=self.key()
        headers=auth_headers(self,key)
        agent='AI-Relay/6.7'
        stream=False
        if self.client_product!='':
            if self.client_product:agent=self.client_product+' '+agent
            headers['Via']='1.1 AI-Relay'
            if self.api=='openai_responses' and body is not None:
                stream=True
                body=dict(body,stream=True,input=[dict(role='user',content=[dict(type='input_text',text=body['input'])])])
        headers.update({'Content-Type':'application/json','User-Agent':agent,
                        'Accept':'text/event-stream' if stream else 'application/json'})
        req=request.Request(url,headers=headers,
                            data=json.dumps(body,ensure_ascii=False).encode() if body is not None else None)
        limit=4_194_304 if body is not None else 2_097_152
        try:
            with request.build_opener(request.ProxyHandler({}),NoRedirect()).open(
                    req,timeout=timeout) as resp:
                data=bytearray()
                stream_pos=0
                while len(data)<=limit:
                    guard()
                    chunk=resp.read1(min(65536,limit+1-len(data)))
                    if not chunk:break
                    data.extend(chunk)
                    if stream and not data[:80].lstrip().startswith(b'{'):
                        finished=False
                        while True:
                            end=data.find(b'\n',stream_pos)
                            if end<0:break
                            line=data[stream_pos:end].strip()
                            stream_pos=end+1
                            if not line.startswith(b'data:'):continue
                            raw=line[5:].strip()
                            if raw==b'[DONE]' or (raw and json.loads(raw).get('type') in
                                    ('response.completed','response.incomplete','response.failed','error')):
                                finished=True
                                break
                        if finished:break
                guard()
            if len(data)>limit:raise ValueError('响应过大')
            if stream and not data.lstrip().startswith(b'{'):
                obj=decode_stream(data)
            else:obj=json.loads(data)
            if not isinstance(obj,dict):raise ValueError('响应格式错误')
            # Do not copy an accidentally echoed key into menus, model labels or reports.
            if json.dumps(key,ensure_ascii=False)[1:-1] in json.dumps(obj,ensure_ascii=False):
                raise RuntimeError('响应包含认证信息，已丢弃。')
            return obj
        except error.HTTPError as exc:
            code=exc.code
            try:
                raw=exc.read(8192)
                if b'unauthorized client' in raw.lower():
                    detail='unauthorized client detected'
                else:detail=error_detail(json.loads(raw),key)
            except Exception:detail=''
            finally:exc.close()
            hint={401:'凭据被拒绝，请核对目标地址与鉴权方式',403:'无访问权限',404:'路径或模型不存在',429:'额度或速率受限'}.get(code,'上游拒绝请求')
            if code in (401,403) and 'unauthorized client' in detail.lower():
                hint='服务端拒绝 AI-Relay 客户端，请向供应商确认此账号是否允许第三方直连或申请客户端授权'
            method='Authorization: Bearer' if 'Authorization' in headers else next(iter(headers))
            path=parse.urlsplit(url).path
            raise RuntimeError(f'HTTP {code} · {req.get_method()} {path} · {method} · {hint} {detail}') from None
        except error.URLError as exc:
            raise RuntimeError(f'连接失败 · {type(exc.reason).__name__} · 请检查网络和证书') from None
        except TimeoutError:
            raise RuntimeError(f'请求超时 · {timeout} s') from None
        except (OSError,ValueError,RecursionError):
            raise RuntimeError('接口未及时返回有效 JSON，或响应过大。') from None

def decode_stream(data):
    # Only the final response is authoritative. Never accept a partial stream as a review.
    chunks=[]
    for line in data.splitlines():
        if not line.startswith(b'data:'):continue
        raw=line[5:].strip()
        if not raw or raw==b'[DONE]':continue
        event=json.loads(raw)
        kind=event.get('type')
        if kind=='response.output_text.delta':chunks.append(event['delta'])
        elif kind in ('response.completed','response.incomplete','response.failed'):
            result=event['response']
            if kind!='response.completed':
                raise RuntimeError('Responses 流未完整结束 · '+kind)
            if not result.get('output') and chunks:
                result['output']=[{'content':[{'type':'output_text','text':''.join(chunks)}]}]
            return result
        elif kind=='error':raise RuntimeError('Responses 流返回错误事件')
    raise RuntimeError('Responses 流缺少 response.completed，未采用部分结果')


def error_detail(obj,key):
    from relay_mask import mask
    err=obj.get('error') or obj
    if not isinstance(err,dict):err={'message':err}
    info=' '.join(str(err[k]) for k in ('type','code','message') if isinstance(err.get(k),(str,int)))
    info=mask(info.replace(key,'[已隐藏]'))
    info=re.sub(r'(?i)sk-[^ ,，]+','[已隐藏]',info)
    return ' '.join(info.split())[:220]


def probe_answer(text):
    answer=re.sub(r'(?is)^\s*<think>.*?</think>', '', text).strip()
    return bool(re.fullmatch(r'(?i)ok[.!。！]?',answer.strip(' "`*')))


def truncated(api,obj):
    if not isinstance(obj,dict):return False
    if api=='anthropic':return obj.get('stop_reason')=='max_tokens'
    if api=='openai_responses':
        if obj.get('status')!='incomplete':return False
        details=obj.get('incomplete_details')
        return not isinstance(details,dict) or details.get('reason') in (None,'max_output_tokens')
    rows=obj.get('choices' if api=='openai_chat' else 'candidates')
    if not isinstance(rows,list) or not rows or not isinstance(rows[0],dict):return False
    return rows[0].get('finish_reason' if api=='openai_chat' else 'finishReason') in ('length','MAX_TOKENS')

def check_completion(api,obj,probe=False):
    if api=='openai_responses':
        field='status'
        reason=obj.get(field)
        valid=(None,'completed')
    elif api=='anthropic':
        field='stop_reason'
        reason=obj.get(field)
        valid=(None,'end_turn','stop_sequence')
        if probe and reason=='stop':valid+=('stop',)
        if probe and reason=='max_tokens':
            # A complete visible answer can precede the output limit.
            text=''.join(x['text'] for x in obj.get('content') or [] if isinstance(x,dict)
                         and x.get('type')=='text' and isinstance(x.get('text'),str))
            if probe_answer(text):return
    else:
        chat=api=='openai_chat'
        rows=obj.get('choices' if chat else 'candidates')
        if not rows or not isinstance(rows[0],dict):raise RuntimeError('响应缺少模型候选结果')
        field='finish_reason' if chat else 'finishReason'
        reason=rows[0].get(field)
        valid=(None,'stop' if chat else 'STOP')
    if reason in valid:return
    # Do not echo arbitrary gateway output into reports.
    hints={'max_tokens':'输出达到上限','length':'输出达到上限','MAX_TOKENS':'输出达到上限',
           'tool_use':'模型请求使用工具','pause_turn':'模型暂停生成','refusal':'模型拒绝回答',
           'content_filter':'内容被过滤','SAFETY':'内容被过滤','failed':'生成失败',
           'incomplete':'输出不完整','cancelled':'生成已取消','tool_calls':'模型请求使用工具'}
    known=isinstance(reason,str) and reason in hints
    value=reason if known else '未知值'
    hint=hints[reason] if known else '未识别的结束状态'
    if probe and reason=='max_tokens':
        hint+='，未收到可验证的文本。请降低推理强度后手动测试'
    raise RuntimeError(f'服务已响应 · {field}={value} · {hint}，已拒绝截断结果。')


def _same_origin_catalog(base,target):
    """Only read-only GET model lists on the exact same origin and fixed paths."""
    try:
        b,t=parse.urlsplit(base),parse.urlsplit(target)
        if (t.scheme,t.hostname,t.port)!=(b.scheme,b.hostname,b.port):return False
        if t.path not in ('/models','/v1/models') or t.fragment or t.username or t.password:return False
        query=parse.parse_qs(t.query,keep_blank_values=True)
        return set(query)<= {'after_id','pageToken'} and all(len(v)==1 for v in query.values())
    except ValueError:
        return False


def _model_levels(p,m,entry):
    values=entry.get('supported_reasoning_levels',entry.get('reasoningLevels'))
    if values is None and isinstance(entry.get('effort'),dict):
        values=entry['effort'].get('supported_levels')
    if p.api=='anthropic':
        capabilities=entry.get('capabilities')
        effort=capabilities.get('effort') if isinstance(capabilities,dict) else None
        if isinstance(effort,dict):
            values=[k for k,v in effort.items() if isinstance(v,dict) and v.get('supported') is True]
            if effort.get('supported') is False:values=[]
    if isinstance(values,list):
        listed=[x.get('effort') if isinstance(x,dict) else x for x in values]
        return (DEFAULT,*(v for v in _LEVELS[p.api] if v in listed)),True
    return p.levels(m),False

def list_models(p,stop=None):
    out=ModelList();cursor='';seen=set();catalog_base=None
    parts=parse.urlsplit(p.url)
    origin=parse.urlunsplit((parts.scheme,parts.netloc,'','',''))
    fallbacks=([origin+'/v1/models',origin+'/models'] if p.api=='anthropic' else [])
    for _ in range(4):
        if stop and stop.is_set():raise RuntimeError('已取消读取模型。')
        key='pageToken' if p.api=='gemini_native' else 'after_id'
        suffix=('?'+parse.urlencode({key:cursor})) if cursor else ''
        if catalog_base is not None:
            obj=p.read(catalog_base+suffix,cancel=stop,same_origin_catalog=True)
        else:
            bases=[p.url+'/models']+[u for u in fallbacks if u!=p.url+'/models']
            last_error=None
            for base in bases:
                try:
                    obj=p.read(base+suffix,cancel=stop,same_origin_catalog=True)
                    catalog_base=base
                    break
                except RuntimeError as exc:
                    last_error=exc
                    if stop and stop.is_set():raise
                    if 'HTTP 404' not in str(exc):raise
            else:
                raise last_error
        rows=obj.get('models' if p.api=='gemini_native' else 'data')
        if not isinstance(rows,list):raise ValueError('接口没有返回模型列表；可手动输入模型 ID。')
        for row in rows:
            if not isinstance(row,dict):continue
            if p.api=='gemini_native':
                methods=row.get('supportedGenerationMethods')
                if not isinstance(methods,list) or 'generateContent' not in methods:continue
            try:name=checked_model(p.api,row.get('name' if p.api=='gemini_native' else 'id'))
            except ValueError:continue
            out[name],declared=_model_levels(p,name,row)
            if declared:out.declared.add(name)
            if len(out)>=500:return out,True
        cursor=(obj.get('nextPageToken') if p.api=='gemini_native' else
                obj.get('last_id') if p.api=='anthropic' and obj.get('has_more') is True else None)
        if not cursor:return out,False
        if not isinstance(cursor,str) or len(cursor)>512 or cursor in seen:return out,True
        seen.add(cursor)
    return out,True
