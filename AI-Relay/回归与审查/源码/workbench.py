"""Interactive Flutter regression and OCR review workbench."""
import ctypes
import json
import os
import queue
import threading
import tkinter as tk
from pathlib import Path
from tkinter import ttk, filedialog, messagebox
from tkinter.scrolledtext import ScrolledText

from jobs import DEFAULT, HOME, repo, snapshot
from regression import regression, SUITES
from reviews import prepare, describe, dispatch, RULE, TARGETS
from routing_ui import Choices, inspect_routes

INK = '#162b40'
GREEN = '#006b61'
BG = '#f0f4f7'
FONT = 'Microsoft YaHei UI'


def preview_pages(raw, original):
    """Break at visual boundaries only. Raw pages concatenate to the exact prompt."""
    if original:
        text = raw
    else:
        try:
            data = json.loads(raw.removeprefix(RULE))
            blocks = [RULE]
            for group in data['rules']:
                blocks += ['适用规则  ' + '、'.join(group['files']), group['rule']]
            for patch in data['patches']:
                blocks += [f"#{patch['file']}  {patch['status']}  {patch['path']}",
                           patch['patch'], *[json.dumps(old,ensure_ascii=False) for old in patch['prior']]]
            text = '\n\n'.join(blocks)
        except (ValueError,TypeError,KeyError):
            text = raw
    pages = []
    while text:
        size = 5800 if not original else 1200
        end = text.rfind('\n',size//2,size) + 1 if len(text)>size else len(text)
        page,text = text[:end or size],text[end or size:]
        if not original:
            page = '\n'.join(line[k:k+155] for line in page.split('\n') for k in range(0,max(1,len(line)),155))
        pages.append(page)
    return pages or ['']


class Bench:
    def __init__(self, win, folder=DEFAULT):
        self.win = win
        win.title('AI Relay   /   回归与审查')
        win.geometry(f'{min(1110, int(win.winfo_screenwidth()*.93))}x{min(790,int(win.winfo_screenheight()*.87))}')
        win.configure(bg=BG)
        win.option_add('*Font', (FONT, 10))
        self.events = queue.Queue()
        self.busy = False
        self.stop = threading.Event()
        self.plan = None
        self.latest = HOME
        self.observed = self.pending = None
        self.folder = tk.StringVar(win, value=str(folder))
        self.suite = tk.StringVar(win, value=SUITES[0])
        self.target = tk.StringVar(win, value=TARGETS[0])
        self.pages = []
        self.page = 0
        self.watch = tk.BooleanVar(win, False)
        self.status = tk.StringVar(win, value='就绪。仅勾选监听后，代码变化才会触发测试。模型审查始终手动发送。')
        self.locked = []

        def row(bg=BG):
            bar = tk.Frame(win, bg=bg)
            bar.pack(fill='x', padx=14, pady=5)
            return bar

        def label(parent, value):
            tk.Label(parent, text=value, fg=INK, bg=BG, font=(FONT, 10, 'bold')).pack(side='left', padx=(0, 8))

        def button(parent, title, action, primary=False, lock=True):
            b = tk.Button(parent, text=title, command=action, borderwidth=0, padx=10, pady=6,
                          bg=GREEN if primary else '#dbe5ee', fg='white' if primary else INK, cursor='hand2')
            b.pack(side='left', padx=4)
            if lock:
                self.locked.append((b, 'normal'))
            return b

        def choice(parent, var, items):
            field = ttk.Combobox(parent, textvariable=var, values=items, state='readonly', width=16)
            field.pack(side='left', padx=(0, 6))
            self.locked.append((field, 'readonly'))

        tk.Label(win, bg=INK, fg='white', font=(FONT, 14, 'bold'), padx=18, pady=12, anchor='w',
                 text='AI Relay    /    回归与审查').pack(fill='x', pady=(0, 8))
        bar = row()
        label(bar, '项目目录')
        entry = ttk.Entry(bar, textvariable=self.folder)
        entry.pack(side='left', fill='x', expand=True)
        self.locked.append((entry, 'normal'))
        button(bar, '选择目录', self.browse)
        button(bar, '报告目录', self.open_reports, lock=False)
        self.cancel_btn = button(bar, '取消任务', self.cancel, lock=False)
        self.cancel_btn.config(state='disabled')
        bar = row()
        label(bar, 'P1  回归')
        choice(bar, self.suite, SUITES)
        button(bar, '运行测试', self.test, True)
        tk.Checkbutton(bar, text='监听此目录并自动回归', bg=BG, variable=self.watch,
                       command=self.watch_changed).pack(side='left', padx=6)
        bar = row()
        label(bar, 'P2  审查')
        choice(bar, self.target, TARGETS)
        button(bar, '查额度', lambda:self.check(False))
        button(bar, '本地预览', self.preview)
        button(bar, '查看发送内容', self.payload)
        self.send_btn = button(bar, '派发并复验', self.send, True)
        self.choices = Choices(win,row,self.locked)
        self.nav = tk.Frame(win,bg=BG)
        self.batch = ttk.Combobox(self.nav,state='readonly',width=12)
        self.batch.pack(side='left')
        self.batch.bind('<<ComboboxSelected>>', lambda e:self.payload())
        self.raw = tk.BooleanVar(win,False)
        tk.Checkbutton(self.nav,text='原始发送文本',bg=BG,variable=self.raw,command=self.payload).pack(side='left')
        button(self.nav,'上一页',lambda:self.goto(-1),lock=False)
        self.page_label = tk.Label(self.nav,bg=BG)
        self.page_label.pack(side='left')
        button(self.nav,'下一页',lambda:self.goto(1),lock=False)
        button(self.nav,'返回清单',lambda:self.show(describe(self.plan)) if self.plan else None,lock=False)
        tk.Label(win, textvariable=self.status, fg=GREEN, bg=BG, anchor='w', wraplength=940,
                 justify='left').pack(fill='x', padx=14, pady=6)
        self.body = ScrolledText(win, relief='flat', wrap='word', font=(FONT, 10), fg=INK,
                                 padx=12, pady=10, spacing3=4, undo=False)
        self.body.pack(fill='both', expand=True, padx=14, pady=(0, 12))
        self.show('P1    自动匹配\n\n优先按未提交改动选择测试。工作区干净时按最近提交匹配。可直接选 Phone Mode、信号与裁剪恢复、全量或上次失败。\n\n'
                  'P2    多模型审查\n\n点「＋ 添加审查」新增任意多路，选择供应商、模型和推理强度。可手输模型 ID。点击「保存配置」保留修改。'
                  'WorkBuddy、Qoder 可在对应行登录和读取模型。查额度不会发代码。'
                  '本地预览后可分页检查发送内容。第三方网关可能重写型号，核验后仍需确认才会发送审查资料。'
                  '未提交改动和最近提交分开处理。再次派发会同步核对同分支、同文件的历史问题。\n\n'
                  '报告保存在本机。工具不自动修改源代码、提交或推送。仅在信任的仓库运行测试。')
        for var in (self.folder, self.target):
            var.trace_add('write', self.invalidate)
        self.suite.trace_add('write', self.reset_watch)
        self.invalidate()
        win.protocol('WM_DELETE_WINDOW', self.close)
        win.after(120, self.poll)
        win.after(4000, self.tick)

    def show(self, text, paged=False):
        if not paged:
            self.nav.pack_forget()
            self.pages = []
        self.body.config(state='normal')
        self.body.delete('1.0','end')
        self.body.insert('1.0', text)
        self.body.yview_moveto(0)
        self.body.config(state='disabled')

    def browse(self):
        path = filedialog.askdirectory(parent=self.win)
        if path:
            self.folder.set(path)

    def open_reports(self):
        self.latest.mkdir(parents=True, exist_ok=True)
        os.startfile(self.latest)

    def reset_watch(self, *args):
        self.observed = self.pending = None
        self.watch.set(False)

    def invalidate(self, *args):
        self.plan = None
        self.nav.pack_forget()
        self.send_btn.config(state='disabled')
        self.reset_watch()

    def watch_changed(self):
        self.pending = self.observed = None
        if self.watch.get():
            self.status.set('监听已开启。首次运行当前测试集，之后变更稳定约 8 秒再运行。关闭窗口即停止。')
        else:
            self.status.set('监听已停止。')

    def cancel(self):
        self.reset_watch()
        self.stop.set()
        self.status.set('正在取消任务…')

    def close(self):
        if self.busy:
            self.cancel()
            self.win.after(300, self.close)
        else:
            self.win.destroy()

    def notify(self, text):
        self.events.put(('notice', text))

    def start(self, kind, fn):
        if self.busy:
            return
        self.stop = threading.Event()
        self.busy = True
        if kind != 'watch':
            self.status.set('正在读取项目状态…')
        for button, state in self.locked:
            button.config(state='disabled')
        self.cancel_btn.config(state='normal')
        def worker():
            try:
                self.events.put((kind, fn()))
            except Exception as exc:
                self.events.put(('error', str(exc)))
        threading.Thread(target=worker, daemon=True).start()

    def test(self):
        folder, suite = self.folder.get(), self.suite.get()
        self.plan = None
        self.nav.pack_forget()
        self.start('run', lambda: regression(repo(folder), suite, self.notify, self.stop))

    def tick(self):
        if self.watch.get() and not self.busy:
            path = self.folder.get()
            self.start('watch', lambda: snapshot(repo(path))['fingerprint'])
        self.win.after(4000, self.tick)

    def preview(self):
        self.reset_watch()
        self.plan = None
        self.nav.pack_forget()
        folder, target = self.folder.get(), self.target.get()
        self.start('preview', lambda: prepare(repo(folder), target, self.stop))

    def payload(self):
        if not self.plan or not self.plan['payloads']:
            self.status.set('请先本地预览。')
            return
        data = self.plan['payloads']
        index = max(0,min(self.batch.current(),len(data)-1))
        self.batch['values']=[f'第 {i+1}/{len(data)} 批' for i in range(len(data))]
        self.batch.current(index)
        self.pages = preview_pages(data[index],self.raw.get())
        self.page = 0
        self.nav.pack(before=self.body.frame,fill='x',padx=14)
        self.goto(0)

    def goto(self,offset):
        if self.pages:
            self.page = max(0,min(self.page+offset,len(self.pages)-1))
            self.page_label.config(text=f'{self.page+1} / {len(self.pages)} 页')
            self.show(self.pages[self.page],True)

    def send(self):
        self.check(True)

    def approve(self,title,text,probe=False):
        if len(text)<850 and text.count('\n')<16:
            ask=messagebox.askokcancel if probe else messagebox.askyesno
            return ask(title,text,parent=self.win,default='cancel' if probe else 'no')
        dialog=tk.Toplevel(self.win)
        dialog.title(title)
        dialog.transient(self.win)
        dialog.geometry(f'{min(self.win.winfo_screenwidth()-60,790)}x{min(self.win.winfo_screenheight()-100,520)}')
        approved=tk.BooleanVar(self.win,False)
        def accept():
            approved.set(True)
            dialog.destroy()
        controls=tk.Frame(dialog)
        controls.pack(side='bottom',fill='x',padx=12,pady=10)
        tk.Button(controls,text='确认核验' if probe else '确认发送',command=accept,bg=GREEN,fg='white').pack(side='right')
        tk.Button(controls,text='取消',command=dialog.destroy).pack(side='right',padx=12)
        content=ScrolledText(dialog,wrap='char',padx=12,pady=10)
        content.pack(fill='both',expand=True)
        content.insert('1.0',text)
        content.config(state='disabled')
        dialog.bind('<Escape>',lambda e:dialog.destroy())
        dialog.grab_set()
        self.win.wait_window(dialog)
        return approved.get()

    def check(self,verify):
        try:
            routes = self.choices.read()
        except (OSError,ValueError) as exc:
            self.status.set(str(exc))
            return
        if verify and not self.plan:
            self.status.set('请先预览。')
            return
        probes = [r.label+'  '+r.provider.host for r in routes if r.provider.api!='codex']
        if verify and probes and not self.approve('先核验模型',
                '以下线路各发一次极短的 OK 探测请求，可能消耗额度。只发送固定短句，不含代码。核验后另行确认审查。\n\n'
                +'\n'.join(probes),probe=True):
            return
        self.status.set('正在查询…')
        self.start('verify' if verify else 'quota',lambda:inspect_routes(routes,verify,self.stop,self.notify))

    def confirm(self, routes, values):
        plan = self.plan
        if not plan or any(problem for _,problem in values):
            self.status.set('模型核验失败，未发送代码。请核对上方提示。')
            return
        count = sum(len(pack) for pack in plan['batches'])
        summary = {r.label:v[0] for r,v in zip(routes,values)}
        detail = '\n\n'.join(label+'\n'+info for label,info in summary.items())
        if not self.approve('确认发送审查资料',
                f"{plan['root']}\n{plan['snap']['branch']}    {plan['target']}\n\n{detail}\n\n"
                + f"将发送 {count} 份补丁、规则及相关旧问题，共 {len(routes)*len(plan['batches'])} 次审查调用。"
                + "网关回报仅代表本次探测。请核对型号、额度及分享权限。"):
            self.status.set('已取消，未发送代码。')
            return
        plan['preflight']=summary
        self.plan = None
        self.nav.pack_forget()
        self.reset_watch()
        self.start('run', lambda: dispatch(plan, routes, self.notify, self.stop))

    def poll(self):
        while not self.events.empty():
            kind, value = self.events.get_nowait()
            if kind == 'notice':
                self.status.set(value)
                continue
            self.busy = False
            for button, state in self.locked:
                button.config(state=state)
            self.cancel_btn.config(state='disabled')
            if kind == 'error':
                self.reset_watch()
                self.status.set('任务停止')
                self.show(value)
            elif kind == 'preview':
                self.plan = value
                self.batch.set('')
                self.show(describe(value))
                self.status.set('仅本地预览，尚未发送。可查看实际发送内容。')
            elif kind in ('quota','verify'):
                routes,values = value
                self.choices.update(values)
                self.status.set('已刷新，未发送代码。')
                if kind == 'verify' and not self.stop.is_set():
                    self.confirm(routes,values)
            elif kind == 'run':
                text, self.latest = value
                self.show(text)
                self.status.set('已保存 ' + str(self.latest))
            elif kind == 'watch' and self.watch.get():
                if value != self.observed and value == self.pending:
                    self.observed = value
                    self.test()
                self.pending = value
            self.send_btn.config(state='normal' if not self.busy and self.plan and self.plan['batches'] else 'disabled')
        self.win.after(120, self.poll)


if __name__ == '__main__':
    ctypes.windll.user32.SetProcessDPIAware()
    root = tk.Tk()
    Bench(root)
    root.mainloop()
