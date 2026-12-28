"""Local login checks and explicit, single-turn connection tests."""
import json
import sys
import subprocess
from pathlib import Path
import re
import tempfile
import time
from jobs import cli, run
from providers import Route, credential, build_request
from api_profiles import SessionProvider


def account(api, login=False):
    args = ['login'] if api=='codex' else ['auth','login']
    with tempfile.TemporaryDirectory() as work:
        try:
            if login:
                code,_,_=run(work,[*cli(api),*args],timeout=300,check=False,isolated=api)
                if code:return '授权失败，请在终端运行 '+api+' '+' '.join(args)
            status=['login','status'] if api=='codex' else ['auth','status','--json']
            code,out,err=run(work,[*cli(api),*status],timeout=12,check=False,isolated=api)
            if code:return '需要授权'
            if api=='claude':
                info=json.loads(out)
                if not info.get('loggedIn'):return '需要授权'
                if info.get('authMethod')!='claude.ai':return '检测到其他凭据，请核对账号'
            elif 'chatgpt' not in (out+err).lower():return '未确认 ChatGPT 授权'
            return '已授权'
        except Exception:
            return '授权检查失败，请检查 CLI 或重新授权'


def probe(route,cancel=None):
    from reviews import routed_call
    start=time.monotonic()
    p=route.provider
    temp=None
    try:
        if p.source and p.source[0]!='manual-session':
            temp=SessionProvider(p.api,p.url,credential(p),p.models,p.auth)
            candidate=Route(temp,route.model,route.effort)
            if build_request(route,'',True)[0]!=build_request(candidate,'',True)[0]:
                return False,'CC Switch 接口路径与协议不匹配，请手动核对基础地址'
            route=candidate
        text,_=routed_call(route,'Reply only with OK.',cancel,True)
        if not isinstance(text,str) or not text.strip():
            return False,'响应缺少有效文本'
        if not re.fullmatch(r'(?i)ok[.!。！]?',text.strip()):
            return False,'模型响应与测试指令不符，未确认连接'
        return True,f'已连接 · {round((time.monotonic()-start)*1000)} ms'
    except RuntimeError as exc:
        return False,str(exc)
    except (KeyError,IndexError,TypeError,ValueError):
        return False,'配置已变化、模型无效或响应结构与协议不符'
    except Exception:
        return False,'无法读取本机配置或启动 CLI'
    finally:
        if temp:temp.forget()


def storage_name():
    return {'win32':'Windows 凭据管理器','darwin':'macOS 钥匙串','linux':'Linux Secret Service'}.get(sys.platform,'系统凭据库')


def windows_vault(uid,secret):
    import win32cred
    # Generic credentials have a 2560-byte blob limit. Write the first part last.
    target='AI-Relay.Review/'+uid
    kind=win32cred.CRED_TYPE_GENERIC
    if secret is not None:
        data=secret.encode()
        chunks=[data[i:i+2400] for i in range(0,len(data),2400)]
        if not 1<=len(chunks)<=16:raise ValueError('凭据长度无效')
        for i in reversed(range(len(chunks))):
            win32cred.CredWrite(dict(Type=kind,TargetName=f'{target}/{i}',UserName='AI-Relay',
                CredentialBlob=bytes([len(chunks)])+chunks[i],Persist=win32cred.CRED_PERSIST_LOCAL_MACHINE),0)
        return
    def read(i):
        return win32cred.CredRead(f'{target}/{i}',kind,0)['CredentialBlob']
    first=read(0)
    count=first[0]
    if not 1<=count<=16:raise ValueError('凭据数据无效')
    chunks=[first]+[read(i) for i in range(1,count)]
    if any(part[0]!=count for part in chunks):raise ValueError('凭据数据不完整')
    return b''.join(part[1:] for part in chunks).decode()


def linux_vault(uid,secret):
    tool=next((str(p) for p in (Path('/usr/bin/secret-tool'),Path('/bin/secret-tool'),
        Path('/run/current-system/sw/bin/secret-tool')) if p.is_file()),None)
    if not tool:raise RuntimeError('请安装 libsecret 的 secret-tool 并解锁 Secret Service')
    action=['lookup'] if secret is None else ['store','--label=AI Relay Review']
    result=subprocess.run([tool,*action,'service','AI-Relay.Review','id',uid],
        input=b'' if secret is None else secret.encode(),stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,timeout=25,check=False)
    if result.returncode:raise RuntimeError('请确认 Secret Service 正在运行且已解锁')
    if secret is None:return result.stdout.decode().rstrip('\r\n')


def keychain(uid,secret=None):
    if not re.fullmatch('[0-9a-f]{32}',uid):raise ValueError('凭据编号无效')
    if sys.platform=='win32':return windows_vault(uid,secret)
    if sys.platform=='linux':return linux_vault(uid,secret)
    if sys.platform!='darwin':raise RuntimeError('当前系统无可用凭据库')
    # Security.framework keeps secrets out of argv, shell history and files.
    import ctypes as c
    lib=c.CDLL('/System/Library/Frameworks/Security.framework/Security')
    service=b'AI-Relay.Review'
    name=uid.encode()
    shared=(None,len(service),service,len(name),name)
    if secret is not None:
        data=secret.encode()
        result=lib.SecKeychainAddGenericPassword(*shared,len(data),data,None)
        if result:raise RuntimeError(f'钥匙串写入失败 ({result})')
        return
    size=c.c_uint32()
    ptr=c.c_void_p()
    result=lib.SecKeychainFindGenericPassword(*shared,c.byref(size),c.byref(ptr),None)
    if result:raise RuntimeError(f'钥匙串读取失败 ({result})')
    try:return c.string_at(ptr,size.value).decode()
    finally:lib.SecKeychainItemFreeContent(None,ptr)


def persist(p):
    # Bind the target inside Keychain so edited settings cannot redirect a saved key.
    keychain(p.source[1],json.dumps([p.api,p.url,p.auth,p.key()]))


def restore(item):
    from providers import route_binding
    uid=item['keychain']
    if not re.fullmatch('[0-9a-f]{32}',uid):raise ValueError
    api,url,auth,secret=json.loads(keychain(uid))
    p=SessionProvider(api,url,secret,auth=auth,uid=uid)
    if item['binding']!=route_binding(p) or item['provider']!=p.name:raise ValueError
    model=item['model']
    p.models[model]=p.levels(model)
    if item['effort'] not in p.models[model]:p.specify_effort(model,item['effort'])
    return p
