"""Windows UI Automation transport for verified, one-shot desktop composer submissions."""
import json
import os
import sys
import time
from pathlib import Path
from contextlib import contextmanager

import win32gui
import win32process
import win32api
import win32event
import win32clipboard as clip
sys.path.insert(0,str(Path(os.environ['LOCALAPPDATA'])/'AI-Relay/desktop'))
import uiautomation as u
from comtypes import COMError

cancel=None


def check_cancel():
    if cancel and win32event.WaitForSingleObject(cancel,0)==0:
        raise Stopped('已取消')


class Stopped(RuntimeError):
    pass


def find(parent, **filters):
    client=u.uiautomation._AutomationClient.instance().IUIAutomation
    cond=None
    for prop,val in filters.items():
        part=client.CreatePropertyCondition(getattr(u.PropertyId,prop+'Property'),val)
        cond=client.CreateAndCondition(cond,part) if cond else part
    found=parent.Element.FindAll(4,cond)
    return [u.Control.CreateControlFromElement(found.GetElement(i)) for i in range(found.Length)]


def process_path(hwnd):
    handle=win32api.OpenProcess(0x1000,False,win32process.GetWindowThreadProcessId(hwnd)[1])
    try:
        return Path(win32process.GetModuleFileNameEx(handle,0)).resolve()
    finally:
        handle.Close()


def matches(path,qoder):
    name='Qoder.exe' if qoder else 'WorkBuddy-app.exe'
    base='Qoder' if qoder else 'WorkBuddy'
    roots=(Path('D:/软件')/base,Path(os.environ['LOCALAPPDATA'])/'Programs'/base)
    return path.name.lower()==name.lower() and any(path.is_relative_to(p.resolve()) for p in roots)


def windows(qoder):
    result=[]
    def check(hwnd,_):
        if not win32gui.IsWindowVisible(hwnd) or win32gui.GetClassName(hwnd)!='Chrome_WidgetWin_1':
            return
        try:
            if matches(process_path(hwnd),qoder):
                result.append(hwnd)
        except OSError:
            pass
    win32gui.EnumWindows(check,None)
    return result


def check_foreground(hwnd,qoder):
    check_cancel()
    if hwnd!=win32gui.GetForegroundWindow() or not matches(process_path(hwnd),qoder):
        raise Stopped('目标窗口已切换，停止派发。')


def locate(w,qoder):
    elems=find(w,ControlType=50005 if qoder else 50019)
    hits=[c for c in elems if c.IsEnabled and not c.IsOffscreen and
          (c.Name in ('新的任务 Ctrl+N','New task Ctrl+N') if qoder else c.Name in ('新建任务','New task'))]
    return hits[0] if len(hits)==1 else None


def prepare_window(api):
    from client_review import launcher
    qoder=api=='qoder_desktop'
    handles=windows(qoder)
    if len(handles)>1:raise Stopped('发现多个客户端窗口，请只保留一个主窗口。')
    if not handles:
        path=launcher(api)
        if path:os.startfile(path)
    end=time.monotonic()+40
    focused=previous=None
    while time.monotonic()<end:
        check_cancel()
        handles=windows(qoder)
        if len(handles)>1:raise Stopped('发现多个客户端窗口，请只保留一个主窗口。')
        if focused is not None and (handles!=[focused] or win32gui.GetForegroundWindow()!=focused):
            # A splash can be replaced by the actual main window. Never take
            # focus back if the user switched away during startup.
            if focused in handles or handles!=[win32gui.GetForegroundWindow()]:
                raise Stopped('目标窗口已切换，停止派发。')
            previous=focused=None
        current=None
        if handles:
            hwnd=handles[0]
            try:
                if win32gui.IsIconic(hwnd):
                    if focused is not None:raise Stopped('客户端已最小化，停止派发。')
                    win32gui.ShowWindow(hwnd,9)
                w=u.ControlFromHandle(hwnd)
                if hwnd!=win32gui.GetForegroundWindow():w.SetFocus()
                if hwnd==win32gui.GetForegroundWindow():
                    focused=hwnd
                    nav=locate(w,qoder)
                    if nav and not blocked(w,find(w,ControlType=50000)):
                        current=nav.GetRuntimeId()
                        if current and current==previous:return w,hwnd
            except COMError:
                pass
        previous=current
        time.sleep(.4)
    raise Stopped('客户端尚未就绪，请先完成登录或首次使用引导，并打开新任务。')


def blocked(w,buttons):
    # A webview can expose the editor behind a dialog. Never accept prompts or
    # click through first-run/account choices on the user's behalf.
    for filters in ({'AriaRole':'dialog'},{'AriaRole':'alertdialog'},{'ControlType':50032}):
        if any(not c.IsOffscreen for c in find(w,**filters)):return True
    return any(not c.IsOffscreen and c.Name.strip().casefold() in {
        '登录','立即登录','注册','同意并继续','开始','开始使用','开始体验','sign in','log in','start','get started',
        'accept and continue'} for c in buttons)


def editor_state(w,qoder):
    """Return (new editor, safe new-task action). Neither while ambiguous/booting."""
    nav=locate(w,qoder)
    if not nav:return None,None
    buttons=[c for c in find(w,ControlType=50000) if not c.IsOffscreen]
    if blocked(w,buttons):return None,None
    editors=[c for c in find(w,ControlType=50004) if not c.IsOffscreen]
    if any(c.IsPassword for c in editors):return None,None
    if qoder:editors=[c for c in editors if 'loop-rich-editor' in c.ClassName]
    if len(editors)>1:return None,None
    edit=editors[0] if editors else None
    if edit and (not edit.IsEnabled or not edit.IsKeyboardFocusable):return None,None
    if qoder:
        switches=[b for b in buttons if b.Name.startswith(('切换新对话的执行者','Switch executor for new'))]
        if len(switches)>1 or (switches and not switches[0].IsEnabled):return None,None
        new=bool(switches)
    else:
        selection=nav.GetSelectionItemPattern()
        if not selection:return None,None
        new=selection.IsSelected
    if not new:
        if edit:
            field=edit.GetValuePattern()
            if not field or field.IsReadOnly:return None,None
            if not blank(field.Value):raise Stopped('发现已有草稿，未覆盖。')
        return None,nav
    # A blank editor normally disables Send. Require a unique visible target;
    # issue() checks that it is enabled after the complete prompt is verified.
    targets=[b for b in buttons if b.Name==('发送消息' if qoder else '发送')]
    if len(targets)!=1:return None,None
    return edit,None


def composer(w,qoder):
    return editor_state(w,qoder)[0]


def value(edit):
    pattern=edit.GetValuePattern()
    if not pattern or pattern.IsReadOnly:raise Stopped('无法读取输入框。')
    return pattern.Value or ''


def blank(text):
    return text in ('','\ufeff','\ufeff\n今天帮你做些什么？@ 添加上下文，/调用技能与指令')


def normal(text):
    return text.replace('\r\n','\n').replace('\u00a0',' ').strip('\ufeff \r\n')


def new_editor(w,hwnd,qoder):
    check_foreground(hwnd,qoder)
    # Chromium invalidates accessibility nodes while switching task pages.
    # Never repeat navigation or paste when the result of an action is unclear.
    end=time.monotonic()+15
    navigated=False
    previous=focused=None
    while time.monotonic()<end:
        check_foreground(hwnd,qoder)
        current=None
        try:
            edit,nav=editor_state(w,qoder)
            if nav and not navigated and focused is None:
                key=nav.GetRuntimeId()
                if key:current=('nav',key)
                if current and previous==current:
                    check_foreground(hwnd,qoder)
                    navigated=True
                    if qoder:nav.GetInvokePattern().Invoke()
                    else:nav.GetLegacyIAccessiblePattern().DoDefaultAction()
            elif edit:
                field=edit.GetValuePattern()
                if field and not field.IsReadOnly and (text:=field.Value) is not None:
                    if not blank(text):raise Stopped('发现已有草稿，未覆盖。')
                    key=edit.GetRuntimeId()
                    if key:current=('edit',key)
                    if current and previous==current:
                        check_foreground(hwnd,qoder)
                        if focused is not None:
                            if focused!=current or not edit.HasKeyboardFocus:
                                raise Stopped('输入框或焦点已变化，未提交。')
                            return edit
                        edit.SetFocus()
                        focused=current
        except COMError:
            current=None
        previous=current
        time.sleep(.25)
    raise Stopped('未找到稳定可写的空白输入框或唯一发送按钮，请完成首次使用引导后手动发送。')


def open_clip():
    for _ in range(20):
        try:
            clip.OpenClipboard()
            return
        except Exception:time.sleep(.025)
    raise Stopped('剪贴板被占用。')


@contextmanager
def clipboard(text):
    open_clip()
    saved=[]
    try:
        fmt=0
        while (fmt:=clip.EnumClipboardFormats(fmt)):
            if fmt in (1,7,16) and clip.IsClipboardFormatAvailable(13):continue
            if fmt==2 and clip.IsClipboardFormatAvailable(8):continue
            raw=clip.GetClipboardData(fmt)
            if not isinstance(raw,(bytes,str)):
                raise Stopped('剪贴板含不能安全还原的格式，已暂停。')
            saved.append((fmt,raw))
        clip.EmptyClipboard()
        try:
            for name in ('ExcludeClipboardContentFromMonitorProcessing','CanIncludeInClipboardHistory','CanUploadToCloudClipboard'):
                clip.SetClipboardData(clip.RegisterClipboardFormat(name),bytes(4))
            clip.SetClipboardText(text,13)
        except Exception:
            clip.EmptyClipboard()
            for fmt,raw in saved:clip.SetClipboardData(fmt,raw)
            raise
    finally:
        clip.CloseClipboard()
    seq=clip.GetClipboardSequenceNumber()
    try:
        open_clip()
        try:
            if clip.GetClipboardData(13)!=text:raise Stopped('剪贴板已变化。')
        finally:clip.CloseClipboard()
        yield seq
    finally:
        open_clip()
        try:
            if (clip.GetClipboardSequenceNumber()==seq and clip.IsClipboardFormatAvailable(13)
                    and clip.GetClipboardData(13)==text):
                clip.EmptyClipboard()
                for fmt,raw in saved:clip.SetClipboardData(fmt,raw)
        finally:clip.CloseClipboard()


def send_button(w,qoder):
    name='发送消息' if qoder else '发送'
    hits=[c for c in find(w,ControlType=50000,Name=name) if not c.IsOffscreen]
    if len(hits)!=1 or not hits[0].IsEnabled:return None
    return hits[0]


def issue(api,prompt,tag):
    qoder=api=='qoder_desktop'
    if not tag.startswith('relay_') or tag not in prompt or api not in ('workbuddy_desktop','qoder_desktop'):
        raise Stopped('批次编号无效')
    w,hwnd=prepare_window(api)
    edit=new_editor(w,hwnd,qoder)
    check_foreground(hwnd,qoder)
    # Large single pastes become attachment chips in WorkBuddy.
    step=len(prompt) if qoder else 1800
    for start in range(0,len(prompt),step):
        if not edit.HasKeyboardFocus or (not blank(value(edit)) if not start else
                                         normal(value(edit))!=normal(prompt[:start])):
            raise Stopped('输入内容或焦点已变化，未提交。')
        with clipboard(prompt[start:start+step]) as seq:
            check_foreground(hwnd,qoder)
            if seq!=clip.GetClipboardSequenceNumber() or any(win32api.GetAsyncKeyState(k)&32768 for k in (16,17,18,91,92)):
                raise Stopped('剪贴板变化或修饰键按下，已暂停。')
            if not edit.HasKeyboardFocus:raise Stopped('输入焦点已切换。')
            u.SendKeys('{Ctrl}v',waitTime=.08)
            end=time.monotonic()+2
            while time.monotonic()<end and normal(value(edit))!=normal(prompt[:start+step]):
                check_foreground(hwnd,qoder)
                time.sleep(.08)
    time.sleep(.35)
    end=time.monotonic()+6
    while time.monotonic()<end:
        check_foreground(hwnd,qoder)
        # Chromium may replace accessible nodes during a page transition. Only
        # repeat read-only lookup, never paste again or retry an uncertain click.
        try:
            button=send_button(w,qoder)
            edit=composer(w,qoder) if button else None
            if edit and normal(value(edit))==normal(prompt):
                action=button.GetInvokePattern()
                if action is None:raise Stopped('客户端未提供发送动作。')
                if not edit.HasKeyboardFocus or normal(value(edit))!=normal(prompt):
                    raise Stopped('输入内容或焦点已变化，未提交。')
                break
        except COMError:
            pass
        time.sleep(.35)
    else:
        raise Stopped('无法核对完整正文或发送按钮，未自动提交。')
    check_foreground(hwnd,qoder)
    print('SUBMITTING',flush=True)
    action.Invoke()


if __name__=='__main__':
    try:
        data=json.load(sys.stdin)
        mutex=win32event.CreateMutex(None,True,'Local\\AI-Relay-Composer')
        if win32api.GetLastError()==183:raise Stopped('其他窗口正在派发。')
        cancel=win32event.CreateEvent(None,True,False,'Local\\AI-Relay-'+data['tag'])
        issue(data['api'],data['prompt'],data['tag'])
        print('SUBMITTED',flush=True)
    except Exception as exc:
        print(str(exc) if isinstance(exc,Stopped) else '客户端控件不可用 '+type(exc).__name__,flush=True)
        sys.exit(2)
