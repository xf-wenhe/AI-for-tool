"""Interactive Flutter regression and OCR review workbench."""
import ctypes
import os
import queue
import threading
import tkinter as tk
from pathlib import Path
from tkinter import ttk, filedialog, messagebox
from tkinter.scrolledtext import ScrolledText

from jobs import DEFAULT, HOME, repo, snapshot
from regression import regression, SUITES
from reviews import prepare, describe, dispatch, MODELS, TARGETS

INK = '#162b40'
GREEN = '#006b61'
BG = '#f0f4f7'
FONT = 'Microsoft YaHei UI'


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
        self.models = {m:tk.BooleanVar(win, True) for m in MODELS}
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
        for model, var in self.models.items():
            box = tk.Checkbutton(bar, text=model, variable=var, bg=BG)
            box.pack(side='left')
            self.locked.append((box, 'normal'))
        button(bar, '本地预览', self.preview)
        button(bar, '查看发送内容', self.payload)
        self.send_btn = button(bar, '派发并复验', self.send, True)
        tk.Label(win, textvariable=self.status, fg=GREEN, bg=BG, anchor='w', wraplength=940,
                 justify='left').pack(fill='x', padx=14, pady=6)
        self.body = ScrolledText(win, relief='flat', wrap='word', font=(FONT, 10), fg=INK,
                                 padx=12, pady=10, spacing3=4, undo=False)
        self.body.pack(fill='both', expand=True, padx=14, pady=(0, 12))
        self.show('P1    自动匹配\n\n优先按未提交改动选择测试。工作区干净时按最近提交匹配。可直接选 Phone Mode、信号与裁剪恢复、全量或上次失败。\n\n'
                  'P2    多模型审查\n\n先用 OCR 在本地预览。核对补丁、规则和旧问题后再派发。派发会将这些资料发送给勾选的模型服务，可能消耗额度。'
                  '未提交改动和最近提交分开处理。再次派发会同步核对同分支、同文件的历史问题。\n\n'
                  '报告保存在本机。工具不自动修改源代码、提交或推送。仅在信任的仓库运行测试。')
        for var in (self.folder, self.target):
            var.trace_add('write', self.invalidate)
        self.suite.trace_add('write', self.reset_watch)
        self.invalidate()
        win.protocol('WM_DELETE_WINDOW', self.close)
        win.after(120, self.poll)
        win.after(4000, self.tick)

    def show(self, text):
        self.body.config(state='normal')
        self.body.delete('1.0','end')
        self.body.insert('1.0', text)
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
        self.start('run', lambda: regression(repo(folder), suite, self.notify, self.stop))

    def tick(self):
        if self.watch.get() and not self.busy:
            path = self.folder.get()
            self.start('watch', lambda: snapshot(repo(path))['fingerprint'])
        self.win.after(4000, self.tick)

    def preview(self):
        self.reset_watch()
        self.plan = None
        folder, target = self.folder.get(), self.target.get()
        self.start('preview', lambda: prepare(repo(folder), target, self.stop))

    def payload(self):
        if self.plan and self.plan['payloads']:
            self.show('\n\n'.join(self.plan['payloads']))
        else:
            self.status.set('请先本地预览。')

    def send(self):
        models = [m for m,v in self.models.items() if v.get()]
        plan = self.plan
        if not plan or not models:
            self.status.set('请先预览并选择模型。')
            return
        count = sum(len(pack) for pack in plan['batches'])
        if not messagebox.askyesno('确认发送审查资料',
                f"{plan['root']}\n{plan['snap']['branch']}    {plan['target']}\n\n将 {count} 份补丁、规则及相关旧问题发送至 "
                + '、'.join(models) + f"。共 {len(models)*len(plan['batches'])} 次调用，可能消耗额度。请确认有权分享，且不含敏感信息。",
                parent=self.win, default='no'):
            return
        self.plan = None
        self.reset_watch()
        self.start('run', lambda: dispatch(plan, models, self.notify, self.stop))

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
                self.show(describe(value))
                self.status.set('仅本地预览，尚未发送。可查看实际发送内容。')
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
