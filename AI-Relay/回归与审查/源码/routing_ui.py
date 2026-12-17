"""Independent reviewer choices. Preferences never include authentication data."""
import json
import os
import sqlite3
import queue
import threading
import review_cli
from providers import MODEL
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from relay_platform import APP_HOME

# Only the legacy Tk front-end uses Tk; Qt must also run on machines without it.
try:
    import tkinter as tk
    from tkinter import ttk
except ImportError:
    tk = ttk = None

from providers import CODEX, CLAUDE, DEFAULT, LEVELS, Route, catalog, quota
from reviews import routed_call

SETTINGS = APP_HOME / 'reviewers.json'


def inspect_routes(routes, verify, cancel, notify):
    queries={}
    guard=threading.Lock()
    def one(route):
        p = route.provider
        if p.api in ('workbuddy_desktop','qoder_desktop'):
            return '沿用桌面账号 · 模型与可用额度请在客户端核对',''
        notify('读取模型和额度  ' + p.name)
        with guard:
            first=p.name not in queries
            ready,answer=queries.setdefault(p.name,(threading.Event(),[]))
        if first:
            try:
                answer.append(quota(p))
            except Exception as exc:
                answer.append(('未知（'+(str(exc)[:35] if isinstance(exc,RuntimeError) else '查询失败')+'）', []))
            finally:
                ready.set()
        ready.wait()
        balance,menu=answer[0]
        verdict = '请求 ' + route.model
        problem = ''
        if p.api == 'codex':
            match = next((m for m in menu if m.get('id') == route.model or m.get('model') == route.model),None)
            if match:
                levels = [v['reasoningEffort'] for v in match.get('supportedReasoningEfforts',[])]
                if route.effort != DEFAULT and levels and route.effort not in levels:
                    problem = '当前账号不支持所选强度'
                verdict = '官方目录已核对，指定 ' + route.model
            elif menu:
                problem = '所选型号不在此账号的可用模型列表'
            else:
                verdict += '（目录不可用，未核验）'
        elif verify and not cancel.is_set():
            notify('核验模型，不发送代码  ' + p.name)
            try:
                _, actual = routed_call(route, 'Reply with OK only.', cancel, probe=True)
                verdict = ('回报 ' + actual if actual == route.model else
                           f'型号不同！请求 {route.model}，回报 {actual}') if actual else verdict + '（服务未回报型号）'
            except Exception as exc:
                problem = str(exc)[:160] if isinstance(exc,RuntimeError) else '核验失败，未收到有效响应'
        else:
            verdict += '（未核验）'
        return f'{p.host}    {verdict}    {balance}    {datetime.now():%H:%M:%S}', problem
    with ThreadPoolExecutor(max_workers=2) as pool:
        values = list(pool.map(one,routes))
    if cancel.is_set():
        raise RuntimeError('已取消')
    return routes, values


class Choices:
    def __init__(self, win, row, locked):
        try:
            self.providers = catalog()
        except sqlite3.Error:
            from providers import Provider, codex_models
            self.providers = {CODEX:Provider(CODEX,'codex','https://chatgpt.com',codex_models())}
        try:
            saved = json.loads(SETTINGS.read_text(encoding='utf8'))
            if not isinstance(saved,list):
                saved = []
        except (OSError,ValueError):
            saved = []
        self.win, self.locked = win, locked
        self.lines, self.rows = [], []
        self.item_controls = []
        self.actions = row()
        self.actions.pack_configure(pady=0)
        self.count=tk.StringVar(win)
        self.button(self.actions,'＋ 添加审查',self.add)
        self.button(self.actions,'保存配置',self.save)
        tk.Label(self.actions,textvariable=self.count,bg=self.actions['bg'],fg='#40596b').pack(side='left',padx=10)
        frame=row()
        self.canvas=tk.Canvas(frame,bd=0,highlightthickness=0,bg=frame['bg'],height=140)
        scroll=ttk.Scrollbar(frame,orient='vertical',command=self.canvas.yview)
        self.canvas.config(yscrollcommand=scroll.set)
        scroll.pack(side='right',fill='y')
        self.canvas.pack(side='left',fill='x',expand=True)
        self.inner=tk.Frame(self.canvas,bg=frame['bg'])
        item=self.canvas.create_window(0,0,window=self.inner,anchor='nw')
        self.inner.bind('<Configure>',lambda e:self.canvas.config(scrollregion=self.canvas.bbox('all')))
        self.canvas.bind('<Configure>',lambda e:self.canvas.itemconfigure(item,width=e.width))
        for i in range(max(1,len(saved)) if saved else 2):
            self.add(saved[i] if i<len(saved) and isinstance(saved[i],dict) else {},initial=True)

    def button(self,bar,title,cmd):
        btn=tk.Button(bar,text=title,command=cmd,bg='#dbe5ee',fg='#162b40',bd=0,
                      padx=7,pady=3,cursor='hand2')
        btn.pack(side='left',padx=3)
        self.locked.append((btn,'normal'))
        return btn

    def add(self,saved_row=None,initial=False):
        i=len(self.lines)
        saved_row=saved_row or {}
        fallback=CODEX if i==0 else 'DeepSeek · CC' if initial and 'DeepSeek · CC' in self.providers else (
            'WorkBuddy' if 'WorkBuddy' in self.providers and not any(x[1].get()=='WorkBuddy' for x in self.lines)
            else 'Qoder' if 'Qoder' in self.providers else CODEX)
        label=saved_row.get('provider',fallback)
        if label not in self.providers:
            label=CODEX
            saved_row={'enabled':False}
        row=tk.Frame(self.inner,bg=self.inner['bg'],pady=3)
        row.pack(fill='x')
        bar=tk.Frame(row,bg=row['bg'])
        bar.pack(fill='x')
        start=len(self.locked)
        enabled=tk.BooleanVar(self.win,saved_row.get('enabled',not initial or i==0))
        check=tk.Checkbutton(bar,text='审查 '+str(i+1),bg=bar['bg'],variable=enabled,command=self.counter)
        check.pack(side='left')
        self.locked.append((check,'normal'))
        fields=[]
        for title,width,mode in [('供应商',19,'readonly'),('模型',21,'normal'),('强度',8,'readonly')]:
            tk.Label(bar,text=title,background=bar['bg'],fg='#40596b').pack(side='left',padx=(3,1))
            box=ttk.Combobox(bar,width=width,state=mode)
            box.pack(side='left',fill='x',expand=title!='强度')
            self.locked.append((box,mode))
            fields.append(box)
        provider,model,effort=fields
        provider['values']=list(self.providers)
        provider.set(label)
        note=tk.StringVar(self.win)
        tk.Label(row,bg=row['bg'],fg='#006b61',textvariable=note,anchor='w',
                 font=('Microsoft YaHei UI',9)).pack(fill='x',padx=10)
        line=(enabled,provider,model,effort,note)
        self.lines.append(line)
        self.rows.append(row)
        self.button(bar,'登录',lambda:self.sign_in(line))
        self.button(bar,'读模型',lambda:self.fetch(line))
        self.button(bar,'移除',lambda:self.remove(line))
        self.item_controls.append(self.locked[start:])
        self.change(line,True)
        if saved_row.get('model'):
            model.set(saved_row['model'])
            self.change(line,False)
        if saved_row.get('effort') in effort['values']:
            effort.set(saved_row['effort'])
        provider.bind('<<ComboboxSelected>>',lambda e:self.change(line,True))
        model.bind('<<ComboboxSelected>>',lambda e:self.change(line,False))
        model.bind('<KeyRelease>',lambda e:self.change(line,False))
        effort.bind('<<ComboboxSelected>>',lambda e:self.change(line,False))
        def wheel(event):
            self.canvas.yview_scroll(-1 if event.delta>0 else 1,'units')
            return 'break'
        for widget in [row,bar,*row.winfo_children(),*bar.winfo_children()]:
            widget.bind('<MouseWheel>',wheel)
        self.counter()
        if not initial:
            self.win.update_idletasks()
            self.canvas.yview_moveto(1.0)

    def counter(self):
        n=sum(x[0].get() for x in self.lines)
        self.count.set(f'已选 {n} / {len(self.lines)} 路  ·  最多并行 2 路  ·  可手输模型 ID')

    def remove(self,line):
        if len(self.lines)==1:
            self.count.set('至少保留一行，可取消勾选。')
            return
        i=self.lines.index(line)
        for item in self.item_controls.pop(i):
            self.locked.remove(item)
        self.lines.pop(i)
        self.rows.pop(i).destroy()
        for j,controls in enumerate(self.item_controls):
            controls[0][0].config(text=f'审查 {j+1}')
        self.counter()

    def sign_in(self,line):
        p=self.providers[line[1].get()]
        if p.api not in review_cli.NAMES:
            line[4].set('此按钮用于 WorkBuddy、Qoder 和 CodeBuddy Code。其他线路沿用已有账号配置。')
            return
        try:
            terminal = review_cli.login(p.api)
            if terminal:
                line[4].set('请在终端登录：' + terminal)
                return
            line[4].set('请在浏览器中完成授权，随后点「读模型」。' if p.api=='qoder' else
                        '在打开的 CLI 窗口按提示登录，或输入 /login。登录后重新核验。')
        except (OSError,RuntimeError) as exc:
            line[4].set(str(exc))

    def fetch(self,line):
        p=self.providers[line[1].get()]
        if p.api not in review_cli.NAMES:
            self.change(line,False)
            line[4].set(p.reason or '已读取本机配置。下拉选择或直接输入模型 ID。')
            return
        line[4].set('正在读取 CLI 的可用模型…')
        done=queue.Queue()
        def worker():
            try:
                models=review_cli.cli_models(p.api)
                done.put(([s for s in models if MODEL.fullmatch(s)],''))
            except Exception as e:
                done.put(([],str(e)))
        def poll():
            if line not in self.lines or line[1].get()!=p.name:
                return
            try:
                names,msg=done.get_nowait()
            except queue.Empty:
                self.win.after(180,poll)
                return
            if names:
                line[2]['values']=names
            line[4].set(msg or (f'读取到 {len(names)} 个模型。可在模型框选择，当前输入已保留。'
                                if names else 'CLI 未列出型号，可手动输入模型 ID。'))
        threading.Thread(target=worker,daemon=True).start()
        self.win.after(180,poll)

    def change(self,line,reset):
        enabled,provider,model,effort,note=line
        p=self.providers[provider.get()]
        if reset:
            model['values']=list(p.models)
            model.set(next(iter(p.models),''))
        choices=p.levels(model.get().strip())
        effort['values']=choices
        if reset or effort.get() not in choices:
            effort.set('medium' if p.api=='codex' and 'medium' in choices else DEFAULT)
        note.set(p.reason or ('独立 CLI 登录  ·  可读模型或手输 ID  ·  auto 由服务动态选择' if p.api in review_cli.NAMES
                              else f'{p.host}    {p.api}    额度待查询。派发前重新核对。'))

    def store(self):
        saved=[]
        for on,provider,model,effort,_ in self.lines:
            name=model.get().strip()
            if name and not MODEL.fullmatch(name):
                raise ValueError('模型 ID 格式不正确')
            saved.append(dict(enabled=on.get(),provider=provider.get(),model=name,effort=effort.get()))
        SETTINGS.parent.mkdir(parents=True,exist_ok=True)
        temp=SETTINGS.with_suffix('.tmp')
        temp.write_text(json.dumps(saved,ensure_ascii=False),encoding='utf8')
        temp.replace(SETTINGS)

    def save(self):
        try:
            self.store()
            self.count.set(f'已保存 {len(self.lines)} 路配置。')
        except (OSError,ValueError) as e:
            self.count.set(str(e))

    def read(self):
        routes=[]
        for on,provider,model,effort,_ in self.lines:
            if on.get():
                routes.append(Route(self.providers[provider.get()],model.get().strip(),effort.get()))
        if not routes:
            raise ValueError('请至少勾选一路审查。')
        if len({r.label for r in routes})!=len(routes):
            raise ValueError('选中项有重复，请选择不同的供应商、模型或强度。')
        self.store()
        return routes

    def update(self,values):
        pairs=iter(values)
        first=None
        for i,(on,_,_,_,note) in enumerate(self.lines):
            if on.get():
                info,problem=next(pairs)
                note.set((problem+'  ' if problem else '')+info)
                if problem and first is None:
                    first=i
        if first is not None:
            self.canvas.yview_moveto(first/len(self.lines))
