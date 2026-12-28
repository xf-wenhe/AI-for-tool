"""Build a read-only Git review scope. All UI/report paths are project-relative."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
import hashlib
import json
import re
import stat
import tempfile
from pathlib import Path

from jobs import cli, git, local_file, run, snapshot, scan, fingerprint

_DIFF = ('--no-ext-diff', '--no-textconv', '--no-color', '--no-renames')
_RAW_PATCH = re.compile(r'^diff --git ', re.MULTILINE)
_LITERAL_TEXT = re.compile(r'^[^"\x00-\x1f\x7f]+$')
_SENSITIVE = re.compile(r'(?i)(^|/)(\.env([.].*)?|credentials.*|id_rsa|.*\.(pem|pfx|key|jks))$')

# Used when the optional OCR CLI is unavailable: the selected model reviews the
# Git file list directly instead of the host aborting the preview.
DEFAULT_RULE = """#### Correctness
Is the logic correct? Are there missing boundary conditions?
Are exceptions handled properly?
Is it thread-safe in concurrent scenarios?

#### Security
Are there security vulnerabilities such as SQL injection or XSS?
Is sensitive information handled correctly?
Is permission validation complete?

#### Performance
Are there obvious performance issues (e.g., N+1 queries, unnecessary loops)?
Are resources properly released?

#### Maintainability
Is the code clear and easy to understand?
Do names accurately express intent?
Does it follow the project's existing code style and architecture patterns?

#### Test Coverage
Do critical logic paths have corresponding test cases?
Do test cases cover boundary conditions?"""


def _ocr_missing():
    try:
        cli('ocr')
    except (RuntimeError, OSError):
        return True
    return False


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
    ignore: bytes = b''

    def narrow_untracked(self, selected):
        # The full Git scan has already applied all user and project ignores.
        # Only expose its selected untracked leaves to OCR's own Git processes.
        self.ignore=b''
        if len(self.untracked)<100 or selected is None:return
        keep=self.untracked.intersection(selected)
        if len(keep)==len(self.untracked):return
        rules={'/*'}
        for name in keep:
            if not _safe(name):return
            parts=name.split('/')
            path=''
            for i,part in enumerate(parts):
                path+='/'+re.sub(r'([*?\[\] ])',r'\\\1',part)
                if i+1<len(parts):
                    rules.add('!'+path+'/')
                    rules.add(path+'/*')
                else:rules.add('!'+path)
        # Each directory exclusion must precede its child exceptions.
        ordered=sorted(rules,key=lambda r:(r.rstrip('/').count('/'),r.startswith('!'),r))
        self.ignore=('\n'.join(ordered)+'\n').encode()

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
        if self.ignore:
            with tempfile.TemporaryDirectory(prefix='relay-scope-') as folder:
                path=Path(folder)/'exclude'
                path.write_bytes(self.ignore)
                return json.loads(run(self.root,cmd,cancel=cancel,git_excludes=path)[1])
        return json.loads(run(self.root, cmd, cancel=cancel)[1])

    def fallback_preview(self, names, cancel):
        status = self._statuses()
        stats = self._stats(names, cancel)
        items = []
        for name in names:
            if cancel and cancel.is_set():raise RuntimeError('已取消')
            insertions, deletions = stats.get(name, (0, 0))
            if not self.new and name in self.untracked:
                status.setdefault(name, 'added')
                insertions = self._lines(name)
            items.append(dict(path=name, status=status.get(name, 'modified'),
                              insertions=insertions, deletions=deletions))
        return dict(reviewable_files=items, reviewable_count=len(items),
                    excluded_count=0, excluded_files=[])

    def _statuses(self):
        if self.new and not self.prefix:
            args = ['diff-tree', '--root', '-m', '-r', '--no-commit-id', self.new]
        else:
            args = ['diff', self.old] + ([self.new] if self.new else [])
        raw = git(self.root, args[0], *_DIFF, '--ignore-submodules=none', '--raw', '--no-abbrev',
                  '-z', *args[1:], '--')
        fields = iter(raw.split('\0'))
        kinds = {}
        for header in fields:
            if header:
                name = next(fields)
                letter = header[1:].split()[-1][:1]
                kinds[name] = {'A': 'added', 'D': 'deleted'}.get(letter, 'modified')
        return kinds

    def _stats(self, names, cancel):
        if not names:
            return {}
        if self.new and not self.prefix:
            args = ['diff-tree', '--root', '-m', '-r', '--no-commit-id', '--numstat', '-z',
                    '--no-renames', self.new, '--', *names]
        else:
            refs = [self.old] + ([self.new] if self.new else [])
            args = ['diff', *_DIFF, '--numstat', '-z', *refs, '--', *names]
        rc, out, _ = run(self.root, ['git', '--no-pager', '-c', 'core.quotepath=false',
                                     '--literal-pathspecs', *args], cancel=cancel, check=False)
        stats = {}
        if rc:
            return stats
        for row in out.split('\0'):
            parts = row.split('\t', 2)
            if len(parts) == 3:
                ins, dele, name = parts
                stats[name] = (int(ins) if ins.isdigit() else 0,
                               int(dele) if dele.isdigit() else 0)
        return stats

    def _lines(self, name):
        path = self.root / name
        try:
            if _linked(path) or not path.is_file() or not path.resolve().is_relative_to(self.root):
                return 0
            if path.stat().st_size >= 100000:
                return 0
            return len(path.read_text(encoding='utf8', errors='replace').splitlines())
        except (OSError, ValueError):
            return 0


class Changes:
    """A flat leaf index plus the real nested Git sources needed to read each patch."""

    def __init__(self, root, state, recent=False, cancel=None):
        self.sources = {}
        self.files = {}
        self.blocked = {}
        self._states = {}
        self._cancel = cancel
        self.ocr_fallback = _ocr_missing()
        self._names = {}
        self._read = snapshot if 'fingerprint' in state else lambda folder: scan(folder,cancel)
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
        self._names[src.prefix] = sorted(names - links.keys())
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
            if self.ocr_fallback:
                ranges = src.flags()[:1] or [()]
                names = [n for n in self._names[prefix] if prefix+n in allowed]
                results = [(ranges[0], src.fallback_preview(names, cancel))]
            else:
                src.narrow_untracked(None if selected is None else
                                     {p[len(prefix):] for p in allowed if self.files[p] is src})
                results = src.previews(cancel)
            for flags, result in results:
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
            if self.ocr_fallback:
                result = {'groups': [{'files': names, 'rule': DEFAULT_RULE}]}
            else:
                result = self.sources[prefix].ocr('rule', flags, names, cancel)
            for group in result['groups']:
                groups.append(dict(group, group_id=len(groups)+1,
                                   files=[prefix+p for p in group['files']]))
        return groups

    def diffs(self, paths, cancel=None):
        '''Combine ordinary tracked patches per Git source without changing the selected bytes.'''
        paths = list(paths)
        grouped = defaultdict(list)
        work = []
        for path in paths:
            src = self.files.get(path)
            if (src and not (src.new and not src.prefix) and not _SENSITIVE.search(path)
                    and _LITERAL_TEXT.fullmatch(path) and path[len(src.prefix):] not in src.untracked):
                grouped[src.prefix].append(path)
            else:
                work.append((None, [path]))
        for prefix, group in grouped.items():
            chunk, size = [], 0
            for path in group:
                chars = len(path) + 3
                if chunk and (len(chunk) == 32 or size + chars > 4800):
                    work.append((prefix, chunk))
                    chunk, size = [], 0
                chunk.append(path)
                size += chars
            if chunk:
                work.append((prefix, chunk))

        def read(task):
            prefix, names = task
            if cancel and cancel.is_set():
                raise RuntimeError('已取消')
            batch = None
            if prefix is not None and len(names) > 1:
                src = self.sources[prefix]
                try:
                    batch = self._tracked_patches(src, names, cancel)
                except (OSError, RuntimeError):
                    if cancel and cancel.is_set():
                        raise
            if batch is not None:
                return batch
            result = {}
            for path in names:
                if cancel and cancel.is_set():
                    raise RuntimeError('已取消')
                result[path] = self.diff(path)
            return result

        with ThreadPoolExecutor(max_workers=4) as pool:
            results = {}
            for chunk in pool.map(read, work):
                results.update(chunk)
        return [results[path] for path in paths]

    @staticmethod
    def _tracked_patches(src, paths, cancel):
        # NUL raw metadata identifies each exact file. Also require its literal
        # per-file patch header, in the same order. Unfamiliar output fails back to
        # the established single-file command rather than guessing boundaries.
        names = [path[len(src.prefix):] for path in paths]
        pre, post = 'a/'+src.prefix, 'b/'+src.prefix
        refs = [src.old] + ([src.new] if src.new else [])
        _, raw, _ = run(src.root, ['git', '--no-pager', '-c', 'core.quotepath=false',
            '--literal-pathspecs', 'diff', *_DIFF, '--src-prefix='+pre, '--dst-prefix='+post,
            '--raw', '--patch', '-z', *refs, '--', *names], cancel=cancel)
        records, sep, body = raw.partition('\0\0')
        if not sep:
            return None
        fields = records.split('\0')
        matches = list(_RAW_PATCH.finditer(body))
        if (len(fields) != 2*len(names) or len(matches) != len(names) or matches[0].start()
                or set(fields[1::2]) != set(names)):
            return None
        result = {}
        for i, (match, path) in enumerate(zip(matches, fields[1::2])):
            start = match.start()
            end = matches[i+1].start() if i+1 < len(matches) else len(body)
            if (not fields[2*i].startswith(':') or fields[2*i].rsplit(' ', 1)[-1] not in ('A','M','D')
                    or not body.startswith(f'diff --git {pre}{path} {post}{path}\n', start)):
                return None
            result[src.prefix+path] = body[start:end]
        return result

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


def review_scope(root, recent, selected, cancel=None, progress=None):
    if selected is None:
        return Changes(root, snapshot(root), recent, cancel)
    if progress:progress(0,0,'检查 Git 状态')
    scope=Changes(root,scan(root,cancel),recent,cancel)
    # Resolve the Git inventory first, including nested repositories. Never
    # open a caller-supplied path outside this validated inventory.
    names=sorted(set(selected))
    if not names or not set(names)<=scope.files.keys():
        raise ValueError('所选文件已变化或不可审查，请刷新后重新勾选。')
    scope.snap=fingerprint(root,dict(scope.snap,selected=names),names,cancel,progress)
    return scope


def unchanged(root, snap, recent, cancel=None, progress=None):
    if 'selected' in snap:
        try:
            return review_scope(root,recent,snap['selected'],cancel,progress).snap==snap
        except ValueError:
            return False
    state = snapshot(root)
    if 'modules' not in snap:
        return state == snap
    return Changes(root, state, recent).snap == snap
