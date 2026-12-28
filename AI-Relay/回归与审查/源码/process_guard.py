"""Cancellable pipe I/O and Windows process-tree ownership for local jobs."""
import subprocess
import threading
import time

from relay_platform import WINDOWS, stop_tree


def _resume(pid):
    # CREATE_SUSPENDED leaves exactly one thread. The process cannot create
    # descendants until it belongs to our non-inheritable job.
    import ctypes as c
    from ctypes import wintypes as w
    import win32api
    import win32process

    class Entry(c.Structure):
        _fields_=[(name,w.DWORD) for name in
                  ('size','usage','tid','pid','base','delta','flags')]

    kernel=c.WinDLL('kernel32',use_last_error=True)
    snapshot=kernel.CreateToolhelp32Snapshot
    snapshot.argtypes=[w.DWORD,w.DWORD]
    snapshot.restype=w.HANDLE
    handle=snapshot(4,0)  # TH32CS_SNAPTHREAD
    if handle==w.HANDLE(-1).value:raise c.WinError(c.get_last_error())
    try:
        entry=Entry()
        entry.size=c.sizeof(entry)
        first,following=kernel.Thread32First,kernel.Thread32Next
        first.argtypes=following.argtypes=[w.HANDLE,c.POINTER(Entry)]
        ok=first(handle,c.byref(entry))
        while ok:
            if entry.pid==pid:
                thread=win32api.OpenThread(2,False,entry.tid)  # THREAD_SUSPEND_RESUME
                try:
                    if win32process.ResumeThread(thread)!=1:
                        raise RuntimeError('无法恢复审查子进程')
                finally:thread.Close()
                return
            entry.size=c.sizeof(entry)
            ok=following(handle,c.byref(entry))
        raise RuntimeError('未找到审查子进程的启动线程')
    finally:win32api.CloseHandle(handle)


def _job():
    import win32job as j
    job=j.CreateJobObject(None,'')
    kind=j.JobObjectExtendedLimitInformation
    limits=j.QueryInformationJobObject(job,kind)
    limits['BasicLimitInformation']['LimitFlags'] |= j.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    j.SetInformationJobObject(job,kind,limits)
    return job


def communicate(cmd,root,env,data,timeout,cancel,flags):
    deadline=time.monotonic()+timeout
    if cancel and cancel.is_set():raise RuntimeError('已取消')
    # Interactive account setup has no cancellation token and may open a
    # browser that belongs to the user. Never own those browser processes.
    job=_job() if WINDOWS and cancel is not None else None
    proc=None
    finished=threading.Event()
    output=[]
    def exchange():
        try:output.append(proc.communicate(data))
        except Exception as exc:output.append(exc)
        finally:finished.set()

    try:
        proc=subprocess.Popen(cmd,cwd=root,env=env,stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                              start_new_session=not WINDOWS,
                              creationflags=flags | (4 if job is not None else 0))
        if job is not None:
            import win32job as j
            j.AssignProcessToJobObject(job,int(proc._handle))
            if cancel and cancel.is_set():raise RuntimeError('已取消')
            _resume(proc.pid)
        # Never write stdin, join pipe readers or call communicate on the
        # supervising thread. Windows can block even on the initial write.
        threading.Thread(target=exchange,daemon=True).start()
        while not finished.wait(.05):
            if cancel and cancel.is_set():raise RuntimeError('已取消')
            if time.monotonic()>=deadline:raise RuntimeError(f'超时 {timeout}s')
        if isinstance(output[0],Exception):raise output[0]
        return proc.returncode,*output[0]
    finally:
        if job is not None:
            try:
                import win32job as j
                j.TerminateJobObject(job,1)
                until=time.monotonic()+2
                while j.QueryInformationJobObject(job,j.JobObjectBasicAccountingInformation)['ActiveProcesses']:
                    if time.monotonic()>=until:raise RuntimeError('子进程退出未确认')
                    time.sleep(.01)
            finally:
                job.Close()
                if proc is not None and proc.poll() is None:
                    proc.kill()
                    proc.wait(timeout=2)
        elif proc is not None and (not finished.is_set() or proc.poll() is None):
            stop_tree(proc)
            proc.wait(timeout=2)
        if proc is not None and not finished.is_set():
            finished.wait(.3)
