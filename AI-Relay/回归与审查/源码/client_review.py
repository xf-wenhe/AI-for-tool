"""Send verified review prompts through desktop clients and match local replies."""
import subprocess
import sys
import json
import os
import re
from review_policy import client_batch, envelope, new_tag
from review_cli import receipt_state, require_receipt_progress
import sqlite3
import threading
import time
from contextlib import closing
from pathlib import Path

from reviews import InvalidFileReference, validate, invoke
from relay_platform import APP_HOME, QODER_DB, WINDOWS

WB = Path.home()/'.workbuddy/projects'
QDB = QODER_DB
APPS = {'workbuddy_desktop':'WorkBuddy', 'qoder_desktop':'Qoder'}
AUTO_CLI = {'workbuddy':'WorkBuddy', 'qoder':'Qoder'}


def launcher(api):
    if not WINDOWS:
        return None  # User switches to the desktop app; no UIA or implicit launch.
    if api=='qoder_desktop':
        choices=[APP_HOME.parent/'Qoder/Qoder Launcher/Qoder Launcher.exe',
                 Path('D:/软件/Qoder/Qoder.exe')]
    elif api=='workbuddy_desktop':
        choices=[Path('D:/软件/WorkBuddy/WorkBuddy.exe'),APP_HOME.parent/'Programs/WorkBuddy/WorkBuddy.exe']
    else:
        raise ValueError('未知客户端')
    return next((p for p in choices if p.is_file()),None)


def decode_reply(text, tag, batch, *, workbuddy=False, final=False):
    # Only accept an answer tied to this exact batch, not an example in the input.
    if tag not in text:
        return None
    decoder=json.JSONDecoder()
    for i,ch in enumerate(text):
        if ch!='{' and not (workbuddy and ch=='['):
            continue
        try:
            data,_=decoder.raw_decode(text,i)
        except (ValueError, RecursionError):
            if workbuddy:
                return None  # Never match a nested object inside an incomplete reply.
            continue
        if not isinstance(data,dict) or data.get('relay_id')!=tag:
            if workbuddy:
                return None
            continue
        if workbuddy:
            # A completed message can still be a progress acknowledgement.
            state=str(data.get('status') or '').strip().casefold()
            if state in ('pending','queued','running','in_progress','streaming'):
                return None
            # Some failures carry an otherwise plausible empty review. Never count
            # these as coverage, and never echo a provider's raw error payload.
            cancelled=state in ('cancelled','canceled')
            if cancelled or state in ('failed','error') or data.get('success') is False or data.get('error'):
                if final:
                    reason='已取消' if cancelled else '失败'
                    raise ValueError('WorkBuddy 已回复，但该批审查'+reason+'。未计入结果，未重发。')
                return None
            if (state not in ('completed','final')
                    and not data.keys() & {'reviewed','skipped','findings','checks','impact','result','error'}):
                return None
            impact=data.get('impact')
            if isinstance(impact,str):
                data['impact']=[impact] if impact.strip() else []
        try:
            validate(data,batch)
        except (KeyError,ValueError,TypeError,AttributeError) as exc:
            if workbuddy and final:
                reason=str(exc) if isinstance(exc,ValueError) else '字段格式错误'
                for field in ('reviewed','findings','checks','skipped','impact'):
                    if field in data and not isinstance(data[field],list):
                        reason=field+(' 应为文字或列表' if field=='impact' else ' 应为列表')
                        break
                raise ValueError('WorkBuddy 已回复，但'+reason+'。本批未计入结果，未重发。') from None
            return None
        return {k:data[k] for k in ('reviewed','skipped','findings','checks','impact') if k in data}
    return None


class Request:
    def __init__(self,route,payload,batch,*,approved_tag=None):
        self.api=route.provider.api
        self.name=APPS[self.api]
        self.batch=batch
        self.tag=approved_tag or new_tag()
        self.prompt=payload if approved_tag else envelope(self.tag,payload)
        self.pending=threading.Event()
        self.done=threading.Event()
        self.response=None
        self.error=''
        self.fallback=''
        self.since=None
        self.cursors={}
        self.matched={}
        self.lock=threading.Lock()

    def arm(self):
        if not self.pending.is_set():
            self.since=time.time()-2
            self.pending.set()

    def submit(self,text,*,final=False):
        try:
            data=decode_reply(text,self.tag,self.batch,workbuddy=self.api=='workbuddy_desktop',final=final)
        except ValueError as exc:
            self.skip(str(exc))
            return True
        if data is None:
            return False
        with self.lock:
            if self.done.is_set():
                return False
            self.response=data
            self.done.set()
            return True

    def skip(self,reason='本批未继续客户端手动交接，未自动重发。'):
        with self.lock:
            if not self.done.is_set():
                self.error=reason
                self.done.set()

    def qoder(self):
        if not QDB.is_file():
            return
        sql="""select a.payload_json from chat_session_messages u
          join chat_session_messages a on (a.session_id=u.session_id and a.turn_id=u.turn_id)
          join chat_sessions s on s.session_id=u.session_id
          where s.deleted_at is null and u.created_at>=? and u.role='user' and instr(u.payload_json,?)>0
            and a.role='assistant' and a.status='completed' and instr(a.payload_json,?)>0"""
        with closing(sqlite3.connect(QDB.as_uri()+'?mode=ro',uri=True,timeout=.4)) as db:
            for (raw,) in db.execute(sql,(int(self.since*1000),self.tag,self.tag)):
                try:
                    text=''.join(x.get('text','') for x in json.loads(raw).get('parts',[])
                                 if x.get('type')=='text' and not x.get('parentToolUseId'))
                except (ValueError, TypeError, AttributeError):
                    continue  # One malformed row must not hide later valid answers.
                if self.submit(text):
                    return

    def workbuddy(self):
        tag=self.tag.encode()
        for path in WB.glob('*/*.jsonl'):
            try:
                stat=path.stat()
                key=(stat.st_ino,stat.st_size,stat.st_mtime_ns)
                last,start=self.cursors.get(path,(None,0))
                if stat.st_mtime<self.since or last==key:
                    continue
                if last and (last[0]!=key[0] or key[1]<=last[1]):
                    start=0
                    self.matched.pop(path,None)  # Replaced or truncated conversation.
                with path.open('rb') as stream:
                    stream.seek(start)
                    for line in stream:
                        # A poll may catch a write before even the tag has arrived.
                        if not line.endswith(b'\n') or tag in line or path in self.matched:
                            try:
                                msg=json.loads(line)
                            except (ValueError, RecursionError):
                                if not line.endswith(b'\n'):
                                    break  # Keep the offset at the last complete JSON record.
                                self.matched.pop(path,None)
                            else:
                                if self._accept_workbuddy(path,msg):
                                    return
                        start=stream.tell()
                self.cursors[path]=key,start
            except OSError:
                continue  # A busy or rotated unrelated file does not block this batch.

    def _accept_workbuddy(self,path,msg):
        if not isinstance(msg,dict) or msg.get('type','message')!='message':
            return False
        role=msg.get('role')
        if role=='user':
            self.matched.pop(path,None)
        stamp=msg.get('timestamp')
        parts=msg.get('content')
        meta=msg.get('providerData',{})
        if (type(stamp) not in (float,int) or not self.since*1000 <= stamp < float('inf')
                or not isinstance(parts,list) or not isinstance(meta,dict)):
            return False
        # Older logs omit both IDs; never cross a session or a turn when present.
        turn=(msg.get('sessionId'),meta.get('conversationRequestId'))
        if role=='user':
            if any(isinstance(p,dict) and p.get('type')=='input_text' and isinstance(p.get('text'),str)
                   and re.search(r'\b'+re.escape(self.tag)+r'\b',p['text'],re.ASCII) for p in parts):
                self.matched[path]=(turn,stamp)
        elif role=='assistant' and msg.get('status')=='completed' and path in self.matched:
            expected,sent=self.matched[path]
            if turn==expected and stamp>=sent:
                text=''.join(p['text'] for p in parts if isinstance(p,dict)
                             and p.get('type')=='output_text' and isinstance(p.get('text'),str))
                return self.submit(text,final=True)
        return False

    def wait(self,stop):
        end=time.monotonic()+1800
        while not self.done.is_set():
            if stop.is_set():
                self.skip('已取消')
                break
            if time.monotonic()>=end:
                self.skip('等待匹配的客户端回执超时，未自动重发。' if self.pending.is_set()
                          else '等待手动交接超时，未开始本批回收。')
                break
            if not self.pending.is_set():
                self.pending.wait(.3)
                continue
            try:
                if self.api=='qoder_desktop':
                    self.qoder()
                else:
                    self.workbuddy()
            except (OSError,ValueError,TypeError,AttributeError,sqlite3.Error):
                pass  # File busy or desktop format changed. Manual import remains available.
            self.done.wait(1.8)
        if self.error:
            raise RuntimeError(self.error)
        return self.response


_send_lock=threading.Lock()


def auto_send(req,stop):
    import win32event
    from jobs import FLAGS
    helper=Path(__file__).with_name('desktop_send.py')
    exe=Path(sys.executable)
    if exe.name.lower()=='pythonw.exe':exe=exe.with_name('python.exe')
    args=[str(exe),'-B','-E','-s','-X','utf8',str(helper)]
    data=json.dumps(dict(api=req.api,tag=req.tag,prompt=req.prompt),ensure_ascii=False).encode()
    cancel=win32event.CreateEvent(None,True,False,'Local\\AI-Relay-'+req.tag)
    with subprocess.Popen(args,cwd=helper.parent,creationflags=FLAGS,stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as child:
        end=time.monotonic()+95
        while True:
            try:
                out=child.communicate(data,timeout=.25)[0].decode('utf8','replace').splitlines()
                break
            except OSError as exc:
                raise RuntimeError('与客户端助手通信中断，发送状态未知，未重发。') from exc
            except subprocess.TimeoutExpired:
                data=None
                if stop.is_set() or time.monotonic()>end:win32event.SetEvent(cancel)
                if time.monotonic()>end+8:
                    child.kill()
                    raise RuntimeError('客户端超时，发送状态未知，未重发。')
    if 'SUBMITTING' in out:
        return  # Never retry an uncertain click.
    if child.returncode!=2:raise RuntimeError('无法确认客户端状态，未重发。')
    req.fallback=next((x for x in reversed(out) if x.strip()),'无法自动发送。')


def _qoder_file_aliases(reply, batch):
    # No conversion, arithmetic, or trimming: only exact ASCII signatures of
    # file IDs this approved batch actually exposes, never paths or row numbers.
    approved = {str(item['file']):item['file'] for item in batch}

    def canonical(value):
        return approved.get(value, value) if type(value) is str else value

    if isinstance(reply.get('reviewed'),list):
        reply['reviewed']=[canonical(value) for value in reply['reviewed']]
    for key in ('skipped','findings'):
        items=reply.get(key)
        if isinstance(items,list):
            for item in items:
                if isinstance(item,dict) and 'file' in item:
                    item['file']=canonical(item['file'])


def _cli_reply(plan,route,payload,cancel):
    api=route.provider.api
    title=AUTO_CLI[api]
    batch,tag=client_batch(plan,api,payload)
    if not tag:
        raise ValueError(title+' CLI 未批准本批编号，未派发。')
    reply=invoke(route,payload,cancel)
    returned=reply.pop('relay_id',None)
    if returned is None:
        raise ValueError(title+' CLI 回执缺少本批编号，未计入结果，未重发。')
    if returned!=tag:
        raise ValueError(title+' CLI 回执编号不符，未计入本批，未重发。')
    # The transport envelope and the matched per-batch result are independent.
    state=receipt_state(reply,inner=True)
    require_receipt_progress(state,title)
    if state!='complete':
        raise ValueError(title+' CLI 没有完成本批审查，未重发。')
    if api=='workbuddy' and isinstance(reply.get('impact'),str):
        impact=reply['impact']
        reply['impact']=[impact] if impact.strip() else []
    if api=='qoder':
        _qoder_file_aliases(reply,batch)
    try:
        validate(reply,batch)
    except (ValueError,TypeError,AttributeError,KeyError) as exc:
        why=str(exc) if isinstance(exc,ValueError) else '字段格式错误'
        if api=='qoder' and isinstance(exc,InvalidFileReference):
            numbers=', '.join(str(item['file']) for item in batch[:12])
            more=f'，另有 {len(batch)-12} 个' if len(batch)>12 else ''
            why=f'{exc.field}：{exc.reason}；本批允许 [{numbers}]{more}'
        raise ValueError(title+' CLI 回执无效：'+why+'。未重发。') from None
    return reply


def reviewer_for(plan,signal,automatic=False,notify=lambda msg:None):
    def review(route,payload,cancel):
        api=route.provider.api
        if api in AUTO_CLI and '_review_profiles' in plan:
            notify(AUTO_CLI[api]+'（自动 CLI）等待本批终态回执…')
            result=_cli_reply(plan,route,payload,cancel)
            notify(AUTO_CLI[api]+'（自动 CLI）已回收本批结果')
            return result
        if api not in APPS:
            return invoke(route,payload,cancel)
        batch,tag=client_batch(plan,api,payload)
        req=Request(route,payload,batch,approved_tag=tag)
        if cancel is None:
            cancel=threading.Event()
        if cancel.is_set():
            raise RuntimeError('已取消')
        if automatic:
            if not _send_lock.acquire(blocking=False):
                notify(req.name+' 等待另一桌面线路完成发送或手动交接…')
                while not _send_lock.acquire(timeout=.3):
                    if cancel.is_set():
                        raise RuntimeError('已取消')
            try:
                if cancel.is_set():raise RuntimeError('已取消')
                req.arm()
                notify(req.name+' 正在新建任务，请暂勿切换窗口或操作剪贴板')
                try:auto_send(req,cancel)
                except (ImportError,OSError):
                    req.fallback='无法启动桌面助手。'
                if cancel.is_set():raise RuntimeError('已取消')
                if req.fallback:
                    notify(req.name+' 未自动提交，等待手动交接；未切换为 CLI。')
                    signal(req)
                    return req.wait(cancel)
            finally:
                _send_lock.release()
            notify(req.name+' 等待本批客户端回执，不会自动重发…')
        else:
            notify(req.name+' 等待手动交接；未自动派发。')
            signal(req)
        result=req.wait(cancel)
        notify(req.name+' 已收到本批审查结果')
        return result
    return review
