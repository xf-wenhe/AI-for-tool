import sys,os,runpy
if sys.argv[1:6]==['-B','-E','-s','-X','utf8']:
    if sys.argv[-1]=='--workbuddy-login-console':
        import ctypes
        ctypes.windll.kernel32.AllocConsole()
        sys.stdin=open('CONIN$','r')
        sys.stdout=sys.stderr=open('CONOUT$','w',buffering=1)
        import review_cli
        sys.exit(review_cli._workbuddy_login_console())
    if sys.argv[-1].endswith('desktop_send.py'):
        import msvcrt,win32api
        sys.stdin=open(msvcrt.open_osfhandle(int(win32api.GetStdHandle(-10)),os.O_RDONLY),'r',encoding='utf8')
        sys.stdout=open(msvcrt.open_osfhandle(int(win32api.GetStdHandle(-11)),os.O_WRONLY),'w',encoding='utf8')
        runpy.run_module('desktop_send',run_name='__main__')
        sys.exit()
import studio
sys.exit(studio.main())
