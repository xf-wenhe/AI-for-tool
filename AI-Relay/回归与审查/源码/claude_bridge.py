"""Single-turn authenticated loopback adapter for an isolated Claude Code process."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import secrets
import threading
from dataclasses import replace

from providers import Route, direct


def events(model, text):
    msg=dict(id='msg_'+secrets.token_hex(10),type='message',role='assistant',content=[],
             model=model,stop_reason=None,stop_sequence=None,usage=dict(input_tokens=0,output_tokens=0))
    parts=[
        dict(type='message_start',message=msg),
        dict(type='content_block_start',index=0,content_block=dict(type='text',text='')),
        dict(type='content_block_delta',index=0,delta=dict(type='text_delta',text=text)),
        dict(type='content_block_stop',index=0),
        dict(type='message_delta',delta=dict(stop_reason='end_turn',stop_sequence=None),
             usage=dict(output_tokens=0)),
        dict(type='message_stop')]
    return ''.join('event: '+part['type']+'\ndata: '+json.dumps(part,ensure_ascii=False)+'\n\n'
                   for part in parts).encode()


def user_text(body):
    messages=body['messages']
    if not messages or messages[-1]['role']!='user':return None
    content=messages[-1]['content']
    if isinstance(content,str):return content
    return next((b['text'] for b in reversed(content) if b.get('type')=='text'),None)


def invoke(work,cmd,route,payload,cancel,probe,run):
    from api_profiles import SessionProvider
    from providers import credential
    provider=route.provider
    original=replace(provider,name=provider.name.removesuffix(' · 独立 Claude Code'),
                     source=('claude',provider.source[1]))
    token=secrets.token_hex(32)
    lock=threading.Lock()
    used=False
    closed=threading.Event()
    failure=None
    reported=None

    class Stop:
        def is_set(self):
            return failure is not None or closed.is_set() or bool(cancel and cancel.is_set())

    stop=Stop()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass

        def setup(self):
            super().setup()
            self.connection.settimeout(5)

        def do_POST(self):
            nonlocal used,failure,reported
            if (self.path.partition('?')[0]!='/v1/messages' or
                not secrets.compare_digest(self.headers.get('x-api-key','').encode(),token.encode())):
                self.send_error(403)
                return
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=8_388_608:raise ValueError
                body=json.loads(self.rfile.read(size))
                text=user_text(body)
                if body.get('model')!=route.model or not isinstance(text,str) or text.strip()!=payload.strip():
                    raise ValueError
            except (ValueError,TypeError,KeyError,AttributeError,IndexError,RecursionError):
                failure='Claude Code 请求与已选模型或输入内容不一致，未发送。'
                self.send_error(400)
                return
            with lock:
                if used or closed.is_set() or (cancel and cancel.is_set()):
                    self.send_error(409)
                    return
                used=True
            try:
                # Only pass the originating CLI product/version, never system context or credentials.
                bound=SessionProvider(original.api,original.url,credential(original),original.models,original.auth)
                try:
                    product=self.headers.get('User-Agent','').partition(' ')[0]
                    if re.fullmatch(r'claude-cli/[0-9.]+',product):
                        object.__setattr__(bound,'client_product',product)
                    else:
                        object.__setattr__(bound,'client_product',None)
                    request=Route(bound,route.model,route.effort)
                    if closed.is_set():raise RuntimeError('独立调用已结束')
                    answer,actual=direct(request,payload,probe,stop)
                    if not answer.strip():raise RuntimeError('上游未返回可用文本')
                    reported=actual or route.model
                finally:bound.forget()
                data=events(reported,answer)
            except Exception as exc:
                failure=str(exc) if isinstance(exc,RuntimeError) else '供应商配置已变化、模型无效或上游响应结构异常'
                self.send_error(400)
                return
            self.send_response(200)
            self.send_header('Content-Type','text/event-stream')
            self.send_header('Content-Length',str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    class LocalServer(ThreadingHTTPServer):
        allow_reuse_address=False
        def handle_error(self,*args):pass

    with LocalServer(('127.0.0.1',0),Handler) as server:
        url='http://127.0.0.1:'+str(server.server_port)
        thread=threading.Thread(target=server.serve_forever,args=(0.05,),daemon=True)
        thread.start()
        try:
            result=run(work,[*cmd,'--bare','--max-turns','1'],stdin=payload,
                       isolated='claude',claude_proxy_url=url,bridge_token=token,
                       cancel=stop,check=False,timeout=105 if probe else 480)
        except RuntimeError as exc:
            if failure:raise RuntimeError(failure) from None
            if cancel and cancel.is_set():raise
            if '超时' in str(exc):
                where='正在等待上游响应' if used and not reported else '正在等待 Claude Code'
                raise RuntimeError('独立调用超时 · '+where+'，未重试') from None
            raise
        finally:
            closed.set()
            server.shutdown()
            thread.join()
    if failure:raise RuntimeError(failure)
    if not reported:raise RuntimeError('独立 Claude Code 未完成本地请求，请核对 CLI 版本、模型和输入格式。')
    return result,reported
