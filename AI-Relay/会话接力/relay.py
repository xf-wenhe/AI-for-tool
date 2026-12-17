"""Local, in-memory search and handoff preview for Windows."""
import ctypes
import queue
import threading
import tkinter as tk
from tkinter import ttk
from tkinter.scrolledtext import ScrolledText
from collections import Counter

from history_local import load
from handoff import PRESETS, MODES, search, snippet, prompt

BG = '#f3f6f9'
INK = '#162b40'
TEAL = '#006b61'
MUTED = '#476075'
FONT = 'Microsoft YaHei UI'


class Relay:
    def __init__(self, win):
        self.win = win
        self.rows = {}
        self.turns = {}
        self.results = queue.Queue()
        self.timer = None
        self.context = None
        self.query = tk.StringVar(value=next(iter(PRESETS.values())))
        self.folder = tk.StringVar(value='全部目录')
        self.source = tk.StringVar(value='全部来源')
        self.mode = tk.StringVar(value=next(iter(MODES)))
        self.total = tk.StringVar()
        self.summary = tk.StringVar()
        self.status = tk.StringVar()
        win.title('接力   /   AI Relay')
        win.configure(bg=BG)
        scale = win.winfo_fpixels('1i') / 96
        w = int(min(1280 * scale, win.winfo_screenwidth() * .94))
        h = int(min(800 * scale, win.winfo_screenheight() * .88))
        win.geometry(f'{w}x{h}')
        win.minsize(min(w, 880), min(h, 520))
        win.option_add('*Font', (FONT, 10))
        st = ttk.Style()
        st.theme_use('clam')
        st.configure('Treeview', font=(FONT, 10), rowheight=int(34 * scale),
                     foreground=INK, background='white', borderwidth=0)
        st.configure('Treeview.Heading', font=(FONT, 9, 'bold'), background='#e6edf3', foreground=MUTED)
        st.map('Treeview', background=[('selected', '#c4ece5')], foreground=[('selected', '#064e49')])
        st.configure('TCombobox', padding=5)
        st.configure('TEntry', padding=6)
        def panel(parent, color=BG, **opts):
            f = tk.Frame(parent, bg=color)
            f.pack(**opts)
            return f

        def label(parent, **opts):
            return tk.Label(parent, bg=parent['bg'], fg=opts.pop('fg', INK), **opts)

        def btn(parent, title, cmd, primary=False):
            return tk.Button(parent, text=title, command=cmd, bg=TEAL if primary else '#e1eaf1',
                             fg='white' if primary else INK, bd=0, padx=12, pady=6, cursor='hand2',
                             activebackground='#b9e4db', activeforeground=INK)

        head = panel(win, INK, fill='x')
        label(head, text='接力  /  AI Relay', fg='white', font=(FONT, 15, 'bold')).pack(side='left', padx=18, pady=12)
        self.refresh = btn(head, '重新读取', self.scan)
        self.refresh.pack(side='right', padx=16)
        btn(head, '回归与审查', self.workbench, True).pack(side='right', padx=4)
        label(head, textvariable=self.total, fg='#bcdadf').pack(side='right')
        controls = panel(win, fill='x', padx=16, pady=(14, 6))
        self.entry = ttk.Entry(controls, textvariable=self.query)
        self.entry.pack(side='left', fill='x', expand=True)
        self.src = ttk.Combobox(controls, textvariable=self.source, state='readonly', width=11)
        self.src.pack(side='left', padx=8)
        self.dirs = ttk.Combobox(controls, textvariable=self.folder, state='readonly', width=34)
        self.dirs.pack(side='left')
        for cb in (self.src, self.dirs):
            cb.bind('<<ComboboxSelected>>', self.render)
        tags = panel(win, fill='x', padx=16, pady=(0, 10))
        for title, term in {**PRESETS, '全部': ''}.items():
            btn(tags, title, lambda v=term: self.query.set(v)).pack(side='left', padx=(0, 5))
        label(tags, text='用 | 分隔关键词，匹配任意一个', fg=MUTED, font=(FONT, 9)).pack(side='right')

        bottom = panel(win, fill='x', side='bottom', padx=16, pady=(6, 10))
        label(bottom, textvariable=self.status, fg=TEAL, anchor='w').pack(fill='x')
        main = tk.PanedWindow(win, bg=BG, sashwidth=9, bd=0, relief='flat', orient='horizontal')
        main.pack(fill='both', expand=True, padx=16)
        left = tk.Frame(main, bg='white')
        right = tk.Frame(main, bg='white')
        main.add(left, width=int(w * .55), minsize=370)
        main.add(right, minsize=320)
        label(left, textvariable=self.summary, font=(FONT, 10, 'bold'), anchor='w').pack(fill='x', padx=10, pady=10)
        foot = panel(left, 'white', fill='x', side='bottom', padx=8, pady=6)
        self.expand = btn(foot, '查看本会话', self.toggle_context)
        self.expand.pack(side='left')
        label(foot, text='Ctrl 多选同目录记录，双击预览交接稿', fg=MUTED, font=(FONT, 9)).pack(side='right')
        treebox = panel(left, 'white', fill='both', expand=True)
        self.tree = tree = ttk.Treeview(treebox, columns=('date', 'source', 'text'), show='headings', selectmode='extended')
        for key, title, width in [('date','日期',96), ('source','来源',104), ('text','用户输入节选',255)]:
            tree.heading(key, text=title, anchor='w')
            tree.column(key, width=int(width * scale), stretch=key == 'text', minwidth=60)
        scroll = ttk.Scrollbar(treebox, orient='vertical', command=tree.yview)
        tree.configure(yscrollcommand=scroll.set)
        scroll.pack(side='right', fill='y')
        tree.pack(fill='both', expand=True, side='left')
        tree.tag_configure('other', background='#f5f8fa')
        tree.bind('<<TreeviewSelect>>', self.show)
        tree.bind('<Double-1>', lambda e: self.build())
        tree.bind('<Return>', lambda e: self.build())
        actions = panel(right, 'white', fill='x', padx=10, pady=8)
        mode = ttk.Combobox(actions, textvariable=self.mode, values=list(MODES), state='readonly', width=10)
        mode.pack(side='left')
        mode.bind('<<ComboboxSelected>>', self.show)
        self.copybtn = btn(actions, '复制交接稿', self.copy, True)
        self.copybtn.pack(side='right')
        btn(actions, '生成预览', self.build).pack(side='right', padx=6)
        label(right, text='仅本机读取   ·   可编辑预览   ·   复制前检查敏感信息', fg=MUTED, font=(FONT, 9)).pack(side='bottom', pady=8)
        self.note = ScrolledText(right, wrap='word', padx=12, pady=8, fg=INK, height=6, width=20,
                                 relief='flat', font=(FONT, 10), spacing2=4, spacing3=6, undo=True)
        self.note.pack(fill='both', expand=True)
        self.query.trace_add('write', self.schedule)
        win.bind('<Control-f>', self.focus)
        win.bind('<Control-Return>', lambda e: self.build())
        self.scan()

    def workbench(self):
        import sys,subprocess
        from pathlib import Path
        entry = Path(__file__).resolve().parents[1] / '回归与审查' / '源码' / 'studio.py'
        if not entry.is_file():
            self.status.set('未找到回归与审查。该工具目录需与会话接力并列。')
            return
        selected = self.selected()
        args = [sys.executable,'-B','-E','-s',str(entry)]
        if selected and selected[0][3]:
            args.append(selected[0][3])
        try:
            subprocess.Popen(args)
        except OSError:
            self.status.set('无法启动回归与审查，请检查 Python 或双击对应目录中的启动脚本。')

    def focus(self, event):
        self.entry.focus_set()
        self.entry.select_range(0, 'end')
        return 'break'

    def scan(self):
        self.refresh.config(state='disabled')
        self.total.set('正在读取本机用户输入…')
        self.status.set('只读扫描四个来源，含压缩归档。不会发送消息或运行测试。')
        def worker():
            try:
                self.results.put(load())
            except Exception as exc:
                self.results.put(({}, [type(exc).__name__], {}))
        threading.Thread(target=worker, daemon=True).start()
        self.poll()

    def poll(self):
        try:
            self.rows, issues, imports = self.results.get_nowait()
        except queue.Empty:
            self.win.after(120, self.poll)
            return
        self.refresh.config(state='normal')
        stats = Counter(k[0] for k in self.rows)
        self.total.set('   '.join(f'{name} {n}' for name, n in stats.most_common()) + f'    /    共 {len(self.rows)}' +
                       (f'    读取异常 {len(issues)}' if issues else ''))
        self.src['values'] = ['全部来源', *stats]
        folders = Counter(v[-1][1] for v in self.rows.values() if v[-1][1])
        self.dirs['values'] = ['全部目录', *[f for f, _ in folders.most_common()]]
        self.render()
        self.status.set('读取异常  ' + '，'.join(issues[:3]) if issues else
                        f'已排除 {sum(imports.values())} 个导入副本。Ctrl + F 搜索，Ctrl + Enter 生成交接稿。')

    def schedule(self, *args):
        if self.timer:
            self.win.after_cancel(self.timer)
        self.timer = self.win.after(220, self.render)

    def toggle_context(self):
        if self.context:
            self.render()
            return
        chosen = self.selected()
        if not chosen:
            return
        self.context = chosen[0][:2]
        self.expand.config(text='返回搜索结果')
        self.list_rows([(self.context, self.rows[self.context])], chosen[0])

    def render(self, event=None):
        if self.timer:
            self.win.after_cancel(self.timer)
        self.timer = None
        self.context = None
        self.expand.config(text='查看本会话')
        q = self.query.get()
        result = search(self.rows, q, self.folder.get() if self.dirs.current() > 0 else '',
                        self.source.get() if self.src.current() > 0 else '')
        self.list_rows(result)

    def list_rows(self, result, focus=None):
        q = self.query.get()
        self.tree.delete(*self.tree.get_children())
        data = sorted([(*key, *hit) for key, hits in result for hit in hits],
                      key=lambda row: row[2], reverse=True)
        self.turns = {str(i): row for i, row in enumerate(data)}
        for i, (name, sid, t, p, s) in self.turns.items():
            self.tree.insert('', 'end', iid=i, values=(t[:10], name, snippet(s, q, 116)),
                             tags=('other',) if int(i) % 2 else ())
        self.summary.set(f'{self.context[0]}   /   本会话全部 {len(data)} 条输入' if self.context else
                         f'{len(result)} 个会话    /    {len(data)} 条匹配输入')
        if data:
            index = str(data.index(focus)) if focus else '0'
            self.tree.selection_set(index)
            self.tree.focus(index)
            self.tree.see(index)
        self.show()

    def selected(self):
        return [self.turns[i] for i in self.tree.selection() if i in self.turns]

    def display(self, text, editable=False):
        self.copybtn.config(state='normal' if editable else 'disabled')
        self.note.config(state='normal')
        self.note.delete('1.0', 'end')
        self.note.insert('1.0', text)
        self.note.edit_reset()
        if not editable:
            self.note.config(state='disabled')

    def show(self, event=None):
        selected = self.selected()
        if not selected:
            self.display('未选中记录。试试其他关键词，或切换至全部目录。')
            return
        self.display('\n\n'.join(f'{name}   /   {t}   /   {sid[:8]}\n{p}\n{snippet(s, self.query.get(), 2200)}'
                                 for name, sid, t, p, s in selected[:12]))
        self.status.set(f'已选 {len(selected)} 条。先生成预览，再检查、编辑和复制。')

    def build(self):
        chosen = self.selected()
        if not 1 <= len(chosen) <= 12:
            self.status.set('请选择 1 至 12 条同目录记录。')
            return
        try:
            self.display(prompt(chosen, self.query.get(), self.mode.get()), True)
            self.status.set('当前 Git 状态已核对或注明不可用。历史输入已节选，粘贴前请核对上下文与隐私。')
        except (ValueError, OSError) as exc:
            self.display(str(exc))
            self.status.set('生成失败，请检查目录。')

    def copy(self):
        if str(self.copybtn['state']) == 'disabled':
            return
        try:
            self.win.clipboard_clear()
            self.win.clipboard_append(self.note.get('1.0', 'end-1c'))
            self.status.set('已复制。粘贴到目标会话即可，未自动发送。')
        except tk.TclError:
            self.status.set('剪贴板被占用，请重试。')


if __name__ == '__main__':
    ctypes.windll.user32.SetProcessDPIAware()
    root = tk.Tk()
    Relay(root)
    root.mainloop()
