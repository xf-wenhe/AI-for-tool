"""Build a read-only Git review scope. All UI/report paths are project-relative."""
from collections import defaultdict
from dataclasses import dataclass
import hashlib
import json
import re
import stat
from pathlib import Path

from jobs import cli, git, local_file, run, snapshot, scan

_DIFF = ('--no-ext-diff', '--no-textconv', '--no-color', '--no-renames')
_SENSITIVE = re.compile(r'(?i)(^|/)(\.env([.].*)?|credentials.*|id_rsa|.*\.(pem|pfx|key|jks))$')


def _safe(name):
    return (name and not any(c in name for c in ('\\', ':', '\n', '\r', '\x00', '\ufffd'))
            and all(p and p not in ('.', '..') and p.casefold() != '.git' for p in name.split('/')))


def _linked(path):
    return path.is_symlink() or bool(getattr(path.lstat(), 'st_file_attributes', 0)
                                     & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def _registered(root, revision):
    if revision:
        arg = ['--blob', revision + ':.gitmodules']
    else:
        cfg = root / '.gitmodules'
        if not cfg.is_file() or _linked(cfg):
            return set()
        arg = ['--file', '.gitmodules']
    rc, text, _ = run(root, ['git', 'config', '--no-includes', *arg, '-z', '--get-regexp',
                             r'^submodule\..*\.path$'], check=False)
    return {row.partition('\n')[2] for row in text.split('\0') if row} if not rc else set()


def _checkout(parent, name):
    # A vacant submodule directory would otherwise discover the parent repository.
    folder = parent
    for part in name.split('/'):
        folder /= part
        if not folder.is_dir() or _linked(folder):
            raise ValueError('子模块未初始化或目录不可用')
    marker = folder / '.git'
    if not marker.exists() or _linked(marker):
        raise ValueError('子模块未初始化或已移除')
    if not folder.resolve().is_relative_to(parent):
        raise ValueError('子模块目录越界')
    if marker.is_file():
        # Only a real inline repository or a Git-managed modules directory is allowed.
        with marker.open('rb') as stream:
            data = stream.read(4096).decode('utf8').strip()
        if not data.startswith('gitdir: '):
            raise ValueError('子模块元数据无效')
        expected = Path(git(parent, 'rev-parse', '--absolute-git-dir').strip()).resolve() / 'modules'
        metadata = (folder / data[8:]).resolve()
        if not metadata.is_relative_to(expected) or not metadata.is_dir():
            raise ValueError('子模块元数据路径不可验证')
    else:
        metadata = marker
    top, location = git(folder, 'rev-parse', '--show-toplevel', '--absolute-git-dir').splitlines()
    if Path(top).resolve() != folder or Path(location).resolve() != metadata:
        raise ValueError('子模块根目录不匹配')
    return folder


@dataclass
class Source:
    root: Path
    prefix: str
    old: str
    new: str
    head: str
    untracked: set

    def records(self):
        # Compare the exact superproject gitlinks, not the most recent child commit.
        if self.new and not self.prefix:
            args = ['diff-tree', '--root', '-m', '-r', '--no-commit-id', self.new]
        else:
            args = ['diff', self.old] + ([self.new] if self.new else [])
        raw = git(self.root, args[0], *_DIFF, '--ignore-submodules=none', '--raw', '--no-abbrev',
                  '-z', *args[1:], '--')
        fields = iter(raw.split('\0'))
        for header in fields:
            if header:
                before, after, old, new, _ = header[1:].split()
                yield next(fields), before, after, old, new

    def flags(self):
        if self.new and not self.prefix:
            return [('--commit', self.new)]
        flags = [] if self.new else [()]
        end = self.new or self.head
        if self.old != end:
            flags.append(('--from', self.old, '--to', end))
        return flags

    def previews(self, cancel):
        for flags in self.flags():
            result = self.ocr('preview', flags, [], cancel)
            yield flags, result
            # OCR ranges use a merge base. For a rollback, the forward side may
            # be empty; classify only actual Git leaves against the other side.
            if flags[:1] == ('--from',) and result.get('merge_base') not in (None, flags[1]):
                reverse = ('--from', flags[3], '--to', flags[1])
                other = self.ocr('preview', reverse, [], cancel)
                for item in other['reviewable_files']:
                    item['insertions'], item['deletions'] = item.get('deletions', 0), item.get('insertions', 0)
                    item['status'] = {'added':'deleted', 'deleted':'added'}.get(item['status'], item['status'])
                yield reverse, other

    def ocr(self, action, flags, paths, cancel):
        cmd = [*cli('ocr'), 'delegate', action, '--format', 'json', *flags]
        if paths:
            cmd += ['--', *paths]
        return json.loads(run(self.root, cmd, cancel=cancel)[1])


class Changes:
    """A flat leaf index plus the real nested Git sources needed to read each patch."""

    def __init__(self, root, state, recent=False, cancel=None):
        self.sources = {}
        self.files = {}
        self.blocked = {}
        self._states = {}
        self._cancel = cancel
        self._read = snapshot if 'fingerprint' in state else scan
        head = state['head']
        self._scan(Source(root, '', head, head if recent else '', head,
                          set() if recent else set(state['untracked'])), state, 0)
        self.dirs = {prefix[:-1] for prefix in self.sources if prefix}
        self.snap = state
        if self._states:
            data = json.dumps(self._states, ensure_ascii=False, sort_keys=True).encode()
            self.snap = dict(state, modules=hashlib.sha256(data).hexdigest())

    def _scan(self, src, state, depth):
        if self._cancel and self._cancel.is_set():
            raise RuntimeError('已取消')
        names = set(src.untracked)
        links = {}
        # Keep the common, plain Git worktree path as inexpensive as the old view.
        if not src.new and src.old == src.head and not state['gitlinks']:
            names.update(state['files'])
        else:
            for name, before, after, old, new in src.records():
                if '160000' in (before, after):
                    links[name] = (before, after, old, new)
                elif '120000' in (before, after):
                    self.blocked[src.prefix + name] = '不审查符号链接'
                else:
                    names.add(name)
        if not src.new and src.old == src.head:
            for name in state['gitlinks']:
                if name not in links:
                    self.blocked[src.prefix + name] = '子模块未就绪或引用已还原'
        self.sources[src.prefix] = src
        for name in names - links.keys():
            path = src.prefix + name
            if not _safe(name):
                self.blocked[path] = '无法安全识别路径'
            if path not in self.blocked:
                self.files[path] = src
        registered = _registered(src.root, src.new) if links else set()
        for name, (before, after, old, new) in links.items():
            key = src.prefix + name
            self._states[key] = [old, new]
            if not _safe(name) or name not in registered or after != '160000':
                self.blocked[key] = '子模块已移除或未注册'
                continue
            if depth >= 8 or (src.new and before != '160000'):
                self.blocked[key] = '子模块层级过深' if depth >= 8 else '新增子模块，没有历史基线'
                continue
            try:
                folder = _checkout(src.root, name)
                current = self._read(folder)
                first = old if before == '160000' else current['head']
                last = new if src.new else ''
                child = Source(folder, key+'/', first, last, current['head'],
                               set() if last else set(current['untracked']))
                self._states[key] += [current['head'], current['branch'], current.get('fingerprint')]
                count = len(self.files) + len(self.blocked)
                self._scan(child, current, depth+1)
                if count == len(self.files) + len(self.blocked):
                    self.sources.pop(child.prefix)
                    self.blocked[key] = '子模块只有引用变化，无可比较的文件改动'
            except (OSError, ValueError, RuntimeError) as exc:
                if self._cancel and self._cancel.is_set():
                    raise RuntimeError('已取消') from exc
                self.blocked[key] = str(exc)[:150] if isinstance(exc, ValueError) else '子模块未就绪或缺少对比提交'

    def rows(self):
        return [(p, '排除 · '+self.blocked[p] if p in self.blocked else '', None)
                for p in sorted(self.files.keys() | self.blocked.keys())]

    def preview(self, selected, cancel):
        if selected is not None and set(selected) - self.files.keys():
            raise ValueError('所选文件已变化或不可审查，请刷新后重新勾选。')
        files, excluded = {}, dict(self.blocked)
        allowed = self.files.keys() if selected is None else selected
        wanted = {self.files[p].prefix for p in allowed}
        self._flags = {}
        disabled = set()
        for prefix, src in self.sources.items():
            if any(prefix.startswith(d) for d in disabled):
                continue
            if prefix not in wanted and not any(p.startswith(prefix) for p in wanted):
                continue
            for flags, result in src.previews(cancel):
                for item in result['excluded_files']:
                    path = prefix + item['path']
                    if path in self.dirs:
                        disabled.add(path+'/')
                    if path in self.files:
                        excluded[path] = item.get('reason') or 'OCR 排除'
                for item in result['reviewable_files']:
                    path = prefix + item['path']
                    if path in allowed and self.files.get(path) is src:
                        files.setdefault(path, dict(item, path=path))
                        self._flags.setdefault(path, flags)
        for path in self.files:
            if path not in allowed:
                excluded.setdefault(path, '未勾选，未审查')
            elif path not in files:
                excluded.setdefault(path, 'OCR 未包含此项')
        included = [v for p, v in files.items() if p not in excluded]
        return dict(reviewable_files=included, reviewable_count=len(included), excluded_count=len(excluded),
                    excluded_files=[dict(path=p, reason=r) for p,r in excluded.items()])

    def rules(self, paths, cancel):
        buckets = defaultdict(list)
        for path in paths:
            prefix = self.files[path].prefix
            buckets[prefix, self._flags[path]].append(path[len(prefix):])
        groups = []
        for (prefix, flags), names in buckets.items():
            result = self.sources[prefix].ocr('rule', flags, names, cancel)
            for group in result['groups']:
                groups.append(dict(group, group_id=len(groups)+1,
                                   files=[prefix+p for p in group['files']]))
        return groups

    def diff(self, path):
        src = self.files.get(path)
        if not src:
            raise ValueError('文件不在当前审查范围，请刷新。')
        if _SENSITIVE.search(path):
            return None
        name = path[len(src.prefix):]
        if name in src.untracked:
            p = local_file(src.root, name)
            if _linked(src.root / name) or p != src.root / name or p.stat().st_size >= 100000:
                return ''
            text = p.read_text(encoding='utf8', errors='replace')
            lines = text.splitlines(keepends=True)
            return (f'--- /dev/null\n+++ b/{path}\n@@ -0,0 +1,{len(lines)} @@\n'
                    + ''.join('+'+line for line in lines)) if text else ''
        if src.new and not src.prefix:
            return git(src.root, 'show', '--format=', *_DIFF, src.new, '--', name)
        refs = [src.old] + ([src.new] if src.new else [])
        return git(src.root, 'diff', *_DIFF, '--src-prefix=a/'+src.prefix,
                   '--dst-prefix=b/'+src.prefix, *refs, '--', name)


def unchanged(root, snap, recent):
    state = snapshot(root)
    if 'modules' not in snap:
        return state == snap
    return Changes(root, state, recent).snap == snap
