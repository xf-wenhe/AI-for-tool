"""Local comparison. The draft never becomes a review payload or changes Git's index."""
from dataclasses import dataclass, field
from difflib import SequenceMatcher
import os
import errno
import sys
from pathlib import Path
import re
import stat
import tempfile

from studio_theme import Qt, label, btn, frame
from PySide6.QtCore import QPoint, Signal, QTimer
from PySide6.QtGui import (QColor, QTextCharFormat, QTextFormat, QTextCursor,
                           QKeySequence, QShortcut, QPainter, QAction)
from PySide6.QtWidgets import (QDialog, QHBoxLayout, QVBoxLayout, QPlainTextEdit,
                               QStackedWidget, QSplitter, QTextEdit, QMessageBox, QSizePolicy,
                               QWidget, QPushButton)
from jobs import git, scan
from review_scope import Changes, _linked, _safe, _SENSITIVE
from reviews import SECRET, patch_problem
from change_browser import DiffColors


_MAX = 192 * 1024
_CONFLICT = '文件、分支或暂存区已变化，未覆盖。请复制所需草稿，关闭并刷新后重新比较。'
_BOM = b'\xef\xbb\xbf'
_HASH = re.compile(r'(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})')
_HEADER = re.compile(r'^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@')


def _plain(text):
    # Qt converts paragraph separators to newlines. Never round-trip these silently.
    return (not re.search(r'[\x00-\x08\x0b-\x1f\x7f\x85\u2028\u2029\ud800-\udfff\ufdd0\ufdd1\ufffd\ufeff]', text)
            and not SECRET.search(text) and text.count('\n') <= 3500
            and all(len(line) <= 4096 for line in text.split('\n')))


def _decode(data):
    bom = data.startswith(_BOM)
    raw = data[3:] if bom else data
    text = raw.decode('utf8')
    eol = '\r\n' if '\r\n' in text else '\n'
    normalized = text.replace(eol, '\n')
    if not _plain(normalized) or normalized.replace('\n', eol) != text:
        raise ValueError('文件包含敏感、混合换行或不支持的内容')
    return normalized, eol, bom


def _safe_name(path):
    return (_safe(path) and not _SENSITIVE.search(path)
            and not any(p.endswith((' ', '.')) or p.casefold() in ('.netrc', '.npmrc', '.pypirc')
                        for p in path.split('/')))


def _absolute(root, path):
    if not _safe_name(path):
        raise ValueError('敏感或不安全的文件路径')
    file = root / path
    if not root.is_absolute() or root.resolve(strict=True) != root or _linked(root):
        raise ValueError('项目路径已变更')
    folder = root
    for part in path.split('/')[:-1]:
        folder /= part
        if not folder.exists() and not folder.is_symlink():
            break  # A deleted directory can still have a read-only Git patch.
        if not folder.is_dir() or _linked(folder):
            raise ValueError('文件目录不是本地普通目录')
    if file.is_symlink() or (file.exists() and (_linked(file) or not stat.S_ISREG(file.lstat().st_mode))):
        raise ValueError('只支持本地普通文件')
    if file.resolve() != file or not file.is_relative_to(root):
        raise ValueError('文件路径不可验证')
    return file


def _stamp(st):
    # Windows fstat and path.stat report different ctime semantics on Python 3.13.
    changed = getattr(st, 'st_birthtime_ns', None) if os.name == 'nt' else st.st_ctime_ns
    return (st.st_dev, st.st_ino, st.st_mode, st.st_size, st.st_mtime_ns, changed)


class _MetadataUnsupported(ValueError):
    """A safe atomic replacement cannot preserve this file's metadata."""


_METADATA = '无法确认原文件元数据可无损保留（属主、权限、ACL 或扩展属性） · 此项只读，未保存。'


def _posix_identity(st):
    return st.st_uid, st.st_gid, getattr(st, 'st_flags', 0)


def _proof(st):
    # Only compare timestamps with the same API: fstat→fstat or lstat→lstat.
    proof = (*_stamp(st), st.st_ctime_ns, st.st_nlink)
    return proof if os.name == 'nt' else (*proof, _posix_identity(st))


def _mac_simple_metadata(fd, target):
    # Darwin has no os.listxattr(). Query the opened inode, including hidden
    # compression attrs, and cross-check the ACL with copyfile's read-only CHECK.
    # Apple copyfile.h: COPYFILE_ACL=1, XATTR=4, CHECK=1<<16, NOFOLLOW_SRC=1<<18.
    # acl_get_fd_np(ACL_TYPE_EXTENDED=0x100) may return ENOENT when absent;
    # never treat another error as absence, or ENOENT without the CHECK result.
    import ctypes
    lib = ctypes.CDLL(None, use_errno=True)
    xattrs = lib.flistxattr
    xattrs.argtypes = (ctypes.c_int, ctypes.c_void_p, ctypes.c_size_t, ctypes.c_int)
    xattrs.restype = ctypes.c_ssize_t
    size = xattrs(fd, None, 0, 0x20)  # XATTR_SHOWCOMPRESSION
    provenance = None
    if size != 0:
        # APFS may automatically attach this system attribute to *ordinary*
        # files and their replacement. Permit only the sole, exact name; its
        # native value must remain byte-identical throughout the save. Never
        # copy, remove or overwrite a provenance attribute to make a save pass.
        name = b'com.apple.provenance'
        if size != len(name) + 1:
            raise _MetadataUnsupported(_METADATA)
        names = ctypes.create_string_buffer(size)
        if xattrs(fd, names, size, 0x20) != size or names.raw != name + b'\0':
            raise _MetadataUnsupported(_METADATA)
        get = lib.fgetxattr
        get.argtypes = (ctypes.c_int, ctypes.c_char_p, ctypes.c_void_p,
                        ctypes.c_size_t, ctypes.c_uint32, ctypes.c_int)
        get.restype = ctypes.c_ssize_t
        length = get(fd, name, None, 0, 0, 0x20)
        if not 0 < length <= 4096:
            raise _MetadataUnsupported(_METADATA)
        value = ctypes.create_string_buffer(length)
        if get(fd, name, value, length, 0, 0x20) != length:
            raise _MetadataUnsupported(_METADATA)
        provenance = value.raw
    acl_get = lib.acl_get_fd_np
    acl_get.argtypes = (ctypes.c_int, ctypes.c_int)
    acl_get.restype = ctypes.c_void_p
    acl_free = lib.acl_free
    acl_free.argtypes = (ctypes.c_void_p,)
    acl_free.restype = ctypes.c_int
    ctypes.set_errno(0)
    acl = acl_get(fd, 0x100)
    acl_errno = ctypes.get_errno()
    if acl:
        acl_free(acl)
        raise _MetadataUnsupported(_METADATA)  # Including explicitly empty ACLs.
    if acl_errno != errno.ENOENT:
        raise _MetadataUnsupported(_METADATA)
    check = lib.copyfile
    check.argtypes = (ctypes.c_char_p, ctypes.c_char_p, ctypes.c_void_p, ctypes.c_uint32)
    check.restype = ctypes.c_int
    # CHECK must corroborate the descriptor result: no ACL, no attributes
    # except the single already-read provenance value if present.
    expected_check = 0 if provenance is None else 4  # COPYFILE_XATTR
    if check(os.fsencode(target), None, None, 1 | 4 | (1 << 16) | (1 << 18)) != expected_check:
        raise _MetadataUnsupported(_METADATA)
    return provenance


def _simple_metadata(fd, target):
    if os.name == 'nt':
        return
    st = os.fstat(fd)
    if st.st_uid != os.geteuid() or getattr(st, 'st_flags', 0) or st.st_mode & 0o7000:
        raise _MetadataUnsupported(_METADATA)
    try:
        if sys.platform == 'darwin':
            return _mac_simple_metadata(fd, target)
        elif sys.platform.startswith('linux'):
            # Includes user metadata and POSIX ACLs exposed as system xattrs.
            # Do not read or copy their values; any present attribute is unsafe.
            if os.listxattr(fd):
                raise _MetadataUnsupported(_METADATA)
        else:
            raise _MetadataUnsupported(_METADATA)
    except (OSError, AttributeError, TypeError, NotImplementedError) as exc:
        raise _MetadataUnsupported(_METADATA) from exc


def _read(root, path, *, simple=False, metadata=False):
    target = _absolute(root, path)
    item = target.lstat()
    if item.st_nlink != 1 or item.st_size > _MAX or not stat.S_ISREG(item.st_mode):
        raise ValueError('不支持链接或超大文件')
    flags = os.O_RDONLY | getattr(os, 'O_BINARY', 0) | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0)
    with os.fdopen(os.open(target, flags), 'rb') as handle:
        opened = os.fstat(handle.fileno())
        if _stamp(opened) != _stamp(item) or opened.st_nlink != 1:
            raise ValueError(_CONFLICT)
        native = _simple_metadata(handle.fileno(), target) if simple else None
        data = handle.read(_MAX + 1)
        if (len(data) != item.st_size or _proof(os.fstat(handle.fileno())) != _proof(opened)
                or _proof(_absolute(root, path).lstat()) != _proof(item)):
            raise ValueError(_CONFLICT)
    result = data, _proof(item)
    return (*result, native) if metadata else result


def _entry(line, name, mode):
    # Require one exact tracked file, never an unresolved index or pathspec expansion.
    key, _, found = line.rstrip('\0').partition('\t')
    bits = key.split()
    if found != name or len(bits) != 3 or bits[0] not in ('100644', '100755'):
        raise ValueError('新增、移动或非普通文件')
    if mode == 'index':
        if bits[2] != '0':
            raise ValueError('暂存区存在冲突')
        return bits[1]
    return bits[2]


@dataclass(frozen=True)
class Document:
    root: Path
    path: str
    patch: str
    disk: bytes
    stamp: tuple
    provenance: tuple
    left: str
    right: str
    eol: str
    bom: bool
    base: str
    staged: bool
    guards: tuple
    base_exists: bool = True
    metadata: bytes | None = field(default=None, repr=False)


def _guard(paths):
    def stamp(p):
        try:
            return _stamp(p.lstat())
        except FileNotFoundError:
            return None
    return tuple((p, stamp(p)) for p in paths)


def _document(root, changes, path, patch, before):
    src = changes.files[path]
    name = path[len(src.prefix):]
    if (src.new or not _HASH.fullmatch(src.old)
            or name.split('/')[-1].casefold() in ('.gitmodules', '.gitattributes')):
        raise ValueError('非现有工作区文件')
    # Reconstruct the full chain on every save. A child is editable only under
    # its exact registered gitlink and its exact checkout.
    chain, guards = [], []
    for prefix, owner in changes.sources.items():
        if not src.prefix.startswith(prefix):
            continue
        folder = owner.root
        if folder != root / prefix or _linked(folder):
            raise ValueError('子模块根路径已变化')
        top, meta, ref = git(folder, 'rev-parse', '--show-toplevel', '--absolute-git-dir',
                             '--symbolic-full-name', 'HEAD').splitlines()
        if Path(top).resolve() != folder:
            raise ValueError('项目根路径已变化')
        guards.extend((Path(meta)/'index',Path(meta)/'HEAD',Path(meta)/'packed-refs'))
        if ref.startswith('refs/') and _safe(ref):
            guards.append(Path(meta)/ref)
        if prefix != src.prefix:
            guards.append(folder/'.gitmodules')
        ident = folder.stat()
        chain.append((prefix, owner.head, owner.old, ref, meta, ident.st_dev, ident.st_ino))
        if prefix:
            link = changes._states[prefix[:-1]]
            if not link[0].strip('0'):
                raise ValueError('新增的子模块')
            parent_prefix = max((p for p in changes.sources if prefix.startswith(p) and p!=prefix),key=len)
            parent = changes.sources[parent_prefix].root
            relative = prefix[len(parent_prefix):-1]
            index = git(parent,'ls-files','-s','-z','--',relative)
            if not re.fullmatch(r'160000 [0-9a-f]{40,64} 0\t'+re.escape(relative)+'\0',index):
                raise ValueError('父仓库子模块引用不可验证')
            # The review snapshot fingerprints the selected files, whereas
            # saving uses cheap status plus the exact file and index proof.
            chain.append((*link[:4], index))
    entry = git(src.root, 'ls-tree', '-z', src.old, '--', name)
    stage = git(src.root, 'ls-files', '-sv', '-z', '--', name)
    untracked = name in src.untracked
    if untracked:
        if entry or stage:
            raise ValueError('新增文件与基准或暂存区冲突')
        staged, indexed = '', ''
    else:
        if not stage.startswith('H '):
            raise ValueError('暂存区文件不可验证')
        staged = stage[2:]
        indexed = _entry(staged, name, 'index')
        if not _HASH.fullmatch(indexed):
            raise ValueError('暂存区文件不可验证')
        if not entry:
            # This scope intentionally shows no-renames diffs. Refuse to treat
            # an indexed rename destination as an ordinary new file.
            rename = git(src.root, 'diff', '--cached', '--no-ext-diff', '--no-textconv',
                         '--find-renames', '--diff-filter=R', '--name-status',
                         '-z', src.old, '--').split('\0')
            if name in rename[2::3]:
                raise ValueError('改名文件仅可查看')
    blob = _entry(entry, name, 'tree') if entry else ''
    if blob and not _HASH.fullmatch(blob):
        raise ValueError('基准文件不可验证')
    attrs = git(src.root, 'check-attr', '-z', 'filter', 'working-tree-encoding', 'ident', '--', name)
    if any(v not in ('unspecified','unset') for v in attrs.split('\0')[2::3]):
        raise ValueError('文件启用了 Git 编码或过滤器')
    if blob and int(git(src.root, 'cat-file', '-s', blob)) > _MAX:
        raise ValueError('基准过大')
    base = git(src.root, 'cat-file', 'blob', blob).encode('utf8') if blob else b''
    data, stamp, metadata = _read(root, path, simple=True, metadata=True)
    if (data, stamp) != before:
        raise ValueError(_CONFLICT)
    if not stamp[2] & stat.S_IWUSR or stamp[2] & 0o7000:
        raise ValueError('文件只读或权限特殊')
    left, _, _ = _decode(base)
    right, eol, bom = _decode(data)
    if not patch and not blob and not right:
        # An empty untracked file has no Git text hunk; keep a labelled
        # comparison so an intentionally emptied file can be edited again.
        patch = f'--- /dev/null\n+++ b/{path}\n@@ -0,0 +0,0 @@\n'
    chain.append((entry, stage, attrs))
    return Document(root, path, patch, data, stamp, tuple(chain), left, right, eol, bom,
                    src.old[:10], bool(indexed) and (indexed != blob or entry[:6] != staged[:6]),
                    _guard(guards), bool(blob), metadata)


def inspect_change(root, state, path, recent=False, cancel=None, *, changes=None):
    """Worker only. Return the original patch even if a safe edit is not possible."""
    if not recent:
        _absolute(root, path)
    changes = changes or Changes(root, state, recent, cancel)
    src = changes.files.get(path)
    if not src or not _safe_name(path):
        raise ValueError('文件不在可查看的审查范围内')
    before = None
    if not recent:
        try:
            before = _read(root, path)
        except (ValueError, OSError):
            pass
    patch = changes.diff(path)
    reason = patch_problem(patch)
    if not recent and before is not None and (not reason or (patch == '' and before[0] in (b'',_BOM))):
        try:
            doc = _document(root, changes, path, patch, before)
            if not patch_problem(doc.patch) and (doc.left != doc.right or not doc.base_exists):
                return doc.patch, doc, ''
        except _MetadataUnsupported as exc:
            return patch, None, str(exc)
        except (ValueError, RuntimeError, OSError):
            pass
    if reason:
        raise ValueError('不能显示此文件：'+reason)
    if recent:
        return patch, None, '历史提交 · 只读'
    return patch, None, '无法确认能安全且无损回写为常规 UTF-8 文件 · 此项只读'


def open_live_preview(root, path, expected, patch):
    """An audit snapshot never supplies bytes for editing a worktree file."""
    stale = '预览对应的工作区已变化。请关闭后重新生成预览，再编辑工作区。'
    try:
        from review_scope import review_scope
        scope = review_scope(root,False,expected.get('selected'))
        state = scope.snap
        if scope.snap != expected:
            return None,stale
        live,doc,reason = inspect_change(root,state,path,changes=scope)
        if live != patch:
            return None,stale
    except (ValueError,OSError,RuntimeError):
        return None,stale
    return doc,reason


def _replace(source, target):
    if os.name == 'nt':
        # Preserve the original Windows security descriptor and alternate streams.
        import ctypes
        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        if not kernel.ReplaceFileW(str(target), str(source), None, 0, None, None):
            raise ctypes.WinError(ctypes.get_last_error())
    else:
        os.replace(source, target)


def save_draft(doc, draft):
    if draft == doc.right:
        return False
    data = (_BOM if doc.bom else b'') + draft.replace('\n', doc.eol).encode('utf8')
    if len(data) > _MAX or not _plain(draft):
        raise ValueError('草稿过大或包含不支持的字符、敏感内容，未保存。')
    target = _absolute(doc.root, doc.path)
    try:
        _, current, reason = inspect_change(doc.root, scan(doc.root), doc.path)
    except (ValueError, RuntimeError, OSError) as exc:
        raise ValueError(_CONFLICT) from exc
    if current != doc:
        if reason == _METADATA or (current is not None and current.metadata != doc.metadata):
            raise _MetadataUnsupported(_METADATA)
        raise ValueError(_CONFLICT)
    with tempfile.NamedTemporaryFile(dir=target.parent, prefix='.relay-', delete=False) as handle:
        temporary = Path(handle.name)
        try:
            if os.name != 'nt':
                if (_simple_metadata(handle.fileno(), temporary) != doc.metadata
                        or _posix_identity(os.fstat(handle.fileno())) != doc.stamp[-1]):
                    raise _MetadataUnsupported(_METADATA)
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
            if os.name != 'nt':
                os.fchmod(handle.fileno(), stat.S_IMODE(doc.stamp[2]))
        except BaseException:
            handle.close()
            temporary.unlink(missing_ok=True)
            raise
    try:
        # A final bounded read after fsync catches edits made during validation.
        # Replace is atomic, not a portable compare-and-swap with external editors.
        if _guard(p for p,_ in doc.guards) != doc.guards:
            raise ValueError(_CONFLICT)
        checked_data, checked_stamp, checked_metadata = _read(
            doc.root, temporary.relative_to(doc.root).as_posix(), simple=True, metadata=True)
        if checked_data != data:
            raise ValueError(_CONFLICT)
        original_data, original_stamp, original_metadata = _read(doc.root, doc.path, simple=True, metadata=True)
        if original_metadata != doc.metadata:
            raise _MetadataUnsupported(_METADATA)
        if (original_data, original_stamp) != (doc.disk, doc.stamp):
            raise ValueError(_CONFLICT)
        if os.name != 'nt' and (checked_stamp[-1] != doc.stamp[-1] or checked_stamp[2] != doc.stamp[2]
                                or checked_metadata != doc.metadata):
            raise _MetadataUnsupported(_METADATA)
        _replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)
    return True


def _edits(old, new):
    # SequenceMatcher ignores popular lines in large files. Do not let that
    # turn a one-line modification surrounded by repeated rows into one huge hunk.
    for tag, a, b, c, d in SequenceMatcher(None, old, new).get_opcodes():
        if tag != 'replace':
            yield tag, a, b, c, d
            continue
        end = min(b-a, d-c)
        tail = 0
        while tail < end and old[b-tail-1] == new[d-tail-1]:
            tail += 1
        # An unequal-length replacement is one operation. Splitting a
        # non-newline-terminated last row could join two unrelated lines.
        shared = end-tail if b-a == d-c else 0
        i = 0
        while i < shared:
            equal = old[a+i] == new[c+i]
            start = i
            while i < shared and (old[a+i] == new[c+i]) == equal:
                i += 1
            yield 'equal' if equal else 'replace', a+start, a+i, c+start, c+i
        if a+i < b-tail or c+i < d-tail:
            yield 'replace', a+i, b-tail, c+i, d-tail
        if tail:
            yield 'equal', b-tail, b, d-tail, d


def aligned(left, right):
    """Equal-length display rows; padding and numbers never enter the draft."""
    old, new = left.splitlines(True), right.splitlines(True)
    rows, blocks = [], []
    for tag, a, b, c, d in _edits(old,new):
        first = len(rows)
        if tag != 'equal':
            blocks.append((first, first+max(b-a, d-c), a, b, c, d))
        for offset in range(max(b-a, d-c)):
            i, j = a+offset, c+offset
            rows.append((i+1 if i < b else 0, old[i] if i < b else '',
                         j+1 if j < d else 0, new[j] if j < d else '', tag != 'equal'))
    return rows, blocks


def patch_rows(patch):
    """Align original Git context without consulting a possibly newer working copy."""
    rows, blocks = [], []
    old, new = [], []
    active = False

    def flush():
        count = max(len(old), len(new))
        if count:
            blocks.append((len(rows), len(rows)+count, 0, 0, 0, 0))
            for i in range(count):
                rows.append((*(old[i] if i < len(old) else (0,'')),
                             *(new[i] if i < len(new) else (0,'')), True))
        old.clear()
        new.clear()

    for line in patch.splitlines(True):
        header = _HEADER.match(line)
        if header:
            flush()
            a, b = map(int, header.groups())
            if rows:
                rows.append((0, '⋯', 0, '⋯', False))
            active = True
        elif not active:
            continue
        elif line.startswith('-'):
            old.append((a,line[1:]))
            a += 1
        elif line.startswith('+'):
            new.append((b,line[1:]))
            b += 1
        elif line.startswith(' '):
            flush()
            rows.append((a,line[1:],b,line[1:],False))
            a += 1
            b += 1
        elif not line.startswith('\\'):
            flush()
            active = False
    flush()
    return rows, blocks


def restored(left, draft, block):
    _, _, a, b, c, d = block
    lines = draft.splitlines(True)
    lines[c:d] = left.splitlines(True)[a:b]
    return ''.join(lines)


def _lines(text):
    # Qt paragraph boundaries, not Python splitlines' larger set of delimiters.
    parts = text.split('\n')
    return [p+'\n' for p in parts[:-1]] + ([parts[-1]] if parts[-1] else [])


def _line_positions(ops, other_count):
    positions = [None]*other_count
    for tag,a,b,c,d in ops:
        if tag=='equal':
            positions[c:d] = range(a,b)
    return positions


def merge_hunks(base, original, draft):
    """Use lines common to all three versions as boundaries. Spans are half-open.

    A row absent from the left is still a real selectable hunk if the opening
    working copy contains it. This lets taking left remain reversible after
    it has removed the only text on the draft side.
    """
    left_ops = list(_edits(base,draft))
    left_at = _line_positions(left_ops,len(draft))
    right_at = _line_positions(_edits(original,draft),len(draft))
    anchors = ((a,b,n) for n,(a,b) in enumerate(zip(left_at,right_at))
               if a is not None and b is not None)
    chunks = []
    a = b = c = 0
    for x,y,z in (*anchors, (len(base),len(original),len(draft))):
        if a<x or b<y or c<z:
            chunks.append((a,x,b,y,c,z))
        a,b,c=x+1,y+1,z+1
    return chunks,left_ops


def _scroll_maps(ops, left_count, right_count):
    left, right = [0]*(left_count+1),[0]*(right_count+1)
    for _,a,b,c,d in ops:
        left[a:b] = [min(right_count,c+min(i,max(0,d-c-1))) for i in range(b-a)]
        right[c:d] = [min(left_count,a+min(i,max(0,b-a-1))) for i in range(d-c)]
    left[-1],right[-1] = right_count,left_count
    return left,right


class _LineNumbers(QWidget):
    def __init__(self, pane):
        super().__init__(pane)
        self.pane = pane

    def paintEvent(self,event):
        pane=self.pane
        painter=QPainter(self)
        painter.fillRect(event.rect(),QColor('#f1f5f9'))
        painter.setFont(pane.font())
        painter.setPen(QColor('#526982'))
        block=pane.firstVisibleBlock()
        while block.isValid():
            y=round(pane.blockBoundingGeometry(block).translated(pane.contentOffset()).top())
            if y>self.height():
                break
            painter.drawText(0,y,self.width()-6,pane.fontMetrics().height(),
                             Qt.AlignRight|Qt.AlignVCenter,str(block.blockNumber()+1))
            block=block.next()
        painter.end()


class _ComparePane(QPlainTextEdit):
    clickedBlock=Signal(int)
    # Plain text / selection / clipboard retain the full document. Only decorations
    # are viewport-local; recompute before paint after scrolling, zoom or resize.
    def __init__(self, colors):
        super().__init__()
        self._rows = ()
        self._range = (-1,-1)
        self._window = None
        self._formats = []
        for background in colors[:2]:
            fmt = QTextCharFormat()
            fmt.setProperty(QTextFormat.FullWidthSelection, True)
            fmt.setBackground(QColor(background))
            fmt.setForeground(QColor(colors[2]))
            self._formats.append(fmt)

    def mousePressEvent(self,event):
        super().mousePressEvent(event)
        if event.button()==Qt.LeftButton:
            self.clickedBlock.emit(self.cursorForPosition(event.position().toPoint()).blockNumber())

    def use_sources(self):
        self._numbers = _LineNumbers(self)
        self._numbers.show()
        self.blockCountChanged.connect(self._number_geometry)
        self.updateRequest.connect(lambda *_:self._numbers.update())
        self._number_geometry()

    def _number_geometry(self):
        if not hasattr(self,'_numbers'):
            return
        margin = self.fontMetrics().horizontalAdvance('9')*len(str(self.blockCount()))+14
        self.setViewportMargins(margin,0,0,0)
        rect=self.viewport().geometry()
        self._numbers.setGeometry(rect.left()-margin,rect.top(),margin,rect.height())

    def resizeEvent(self,event):
        super().resizeEvent(event)
        self._number_geometry()

    def marks(self, rows, start, end):
        if self._rows is not rows or self._range != (start,end):
            self._window = None
        self._rows, self._range = rows,(start,end)
        self._decorate()

    def _decorate(self):
        rows = self._rows
        if len(rows) <= 100:
            lo,hi = 0,len(rows)
        else:
            lo = max(0,self.firstVisibleBlock().blockNumber()-2)
            last = self.cursorForPosition(QPoint(0,max(0,self.viewport().height()-1)))
            hi = min(len(rows),last.blockNumber()+3)
        if self._window == (lo,hi):
            return
        self._window = lo,hi
        start,end = self._range
        selected = []
        for n in range(lo,hi):
            if rows[n][-1]:
                mark = QTextEdit.ExtraSelection()
                mark.cursor = QTextCursor(self.document().findBlockByNumber(n))
                mark.format = self._formats[start<=n<end]
                selected.append(mark)
        self.setExtraSelections(selected)

    def paintEvent(self,event):
        self._decorate()
        super().paintEvent(event)


def _pane(name, readonly=True, colors=None):
    pane = _ComparePane(colors) if colors else QPlainTextEdit()
    # Qt zoom uses point sizes: a pixel-only theme font otherwise zooms from -1 pt.
    pane.setStyleSheet("QPlainTextEdit{font-size:9.75pt;}")
    pane.setAccessibleName(name)
    pane.setReadOnly(readonly)
    pane.setLineWrapMode(QPlainTextEdit.NoWrap)
    pane.setVerticalScrollBarPolicy(Qt.ScrollBarAlwaysOn)
    pane.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOn)
    pane.setTabStopDistance(pane.fontMetrics().horizontalAdvance(' ')*4)
    return pane


def _ask(parent, title, text):
    box = QMessageBox(QMessageBox.Question, title, '', QMessageBox.Yes | QMessageBox.No, parent)
    box.setTextFormat(Qt.PlainText)
    box.setText(text)
    box.setDefaultButton(QMessageBox.No)
    box.button(QMessageBox.Yes).setText('确认保存' if '保存' in title else '放弃草稿')
    box.button(QMessageBox.No).setText('返回')
    return box.exec() == QMessageBox.Yes


class DiffDialog(QDialog):
    saved = Signal(object)
    verified = Signal(object,str)

    def __init__(self, parent, path, scope, patch, document=None, reason='预览快照 · 只读'):
        super().__init__(parent)
        if not _safe_name(path) or patch_problem(patch):
            raise ValueError('不显示敏感或不可审查的文件')
        self.setWindowTitle('文件差异  ·  '+path)
        self.setObjectName('local_diff')
        self.setAttribute(Qt.WA_DeleteOnClose)
        self.setWindowModality(Qt.WindowModal)
        self.resize(min(parent.width(),1220),min(parent.height(),780))
        self.doc,self.busy,self.block=None,False,-1
        self.path,self.note=path,reason
        self.blocks,self.rows=[],[]
        self._read_live=self._live_valid=None
        self._maps=()
        self._refreshing=self._syncing=False
        self._valid_draft=True
        self._dirty=False
        self._timer=QTimer(self)
        self._timer.setSingleShot(True)
        self._timer.setInterval(85)
        self._timer.timeout.connect(self._refresh_hunks)

        self.raw=_pane('原始 Git 补丁')
        self.raw.setPlainText(patch)
        self.raw.colors=DiffColors(self.raw.document())
        self.left=_pane('左侧基准（只读）',colors=('#ffeded','#ffceca','#942a2d'))
        self.right=_pane('右侧草稿',colors=('#e3f8f0','#abefd7','#055741'))
        self.tabs=QStackedWidget()
        self.tabs.addWidget(self.raw)
        self.pair=QSplitter(Qt.Horizontal)
        self.tabs.addWidget(self.pair)
        self.pair.setChildrenCollapsible(False)
        self.old_title,self.new_title=label('基准','h'),label('改动','h')
        self.gutter=QWidget()
        self.gutter.setObjectName('merge_gutter')
        self.gutter.setFixedWidth(98)
        self.gutter.hide()
        for side,(title,pane,color) in enumerate(((self.old_title,self.left,'#943532'),
                                                  (self.new_title,self.right,'#056a58'))):
            if side:
                self.pair.addWidget(self.gutter)
            card,column=frame('card',vertical=True,margin=1,gap=0)
            title.setStyleSheet('color:'+color+';padding:8px 12px;')
            column.addWidget(title)
            column.addWidget(pane,1)
            self.pair.addWidget(card)
            self.pair.setStretchFactor(side*2,1)
            pane.verticalScrollBar().valueChanged.connect(lambda _,s=side:self._sync(s))
            pane.cursorPositionChanged.connect(lambda s=side:self._picked(s))
            pane.clickedBlock.connect(lambda line,s=side:self._picked(s,line))
            pane.setContextMenuPolicy(Qt.CustomContextMenu)
            pane.customContextMenuRequested.connect(lambda p,s=side:self._context(s,p))
        self.pair.setSizes([1,98,1])

        self.compare=btn('左右对比',self._compare,kind='tab')
        self.original=btn('原始补丁',self._original,kind='tab')
        self.live=btn('核对并打开右侧草稿…',self._load_live,kind='primary',
                      tip='核对当前文件是否与只读预览一致；此步不写入文件')
        self.previous=btn('',lambda:self.go(self.block-1),'up','flat','上一处差异')
        self.following=btn('',lambda:self.go(self.block+1),'down','flat','下一处差异')
        self.location=label('','green')
        self.restore=btn('采用左侧',lambda:self._choose(0),kind='btn')
        self.keep=btn('采用右侧',lambda:self._choose(1),kind='btn',
                      tip='只恢复所选段在打开窗口时的工作区内容，不改其他草稿')
        self.choices=QWidget(self.gutter)
        choices=QVBoxLayout(self.choices)
        choices.setContentsMargins(2,0,2,0)
        choices.setSpacing(4)
        choices.addWidget(self.restore)
        choices.addWidget(self.keep)
        self.choices.resize(self.gutter.width(),self.choices.sizeHint().height())
        self.undo=btn('撤销',lambda:self._undo(False),kind='flat')
        self.redo=btn('重做',lambda:self._undo(True),kind='flat')
        self.write=btn('保存…',self._save,'save','primary')
        self.status=label('','muted')
        self.status.setWordWrap(True)
        self.head=label(path,'mono')
        self.head.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred)
        self.head.setToolTip(path)

        body=QVBoxLayout(self)
        body.setContentsMargins(14,10,14,12)
        heading=QHBoxLayout()
        self.badge=label(scope,'green')
        heading.addWidget(self.badge)
        heading.addWidget(self.head,1)
        heading.addWidget(self.live)
        heading.addWidget(btn('关闭',self.close,'close','flat'))
        body.addLayout(heading)
        bar=QHBoxLayout()
        bar.setSpacing(4)
        for tab in (self.compare,self.original):
            tab.setCheckable(True)
            bar.addWidget(tab)
        bar.addStretch()
        for control in (self.previous,self.location,self.following):
            bar.addWidget(control)
        body.addLayout(bar)
        body.addWidget(self.tabs,1)
        actions=QHBoxLayout()
        actions.addWidget(self.status,1)
        for control in (self.undo,self.redo,self.write):
            actions.addWidget(control)
        body.addLayout(actions)
        self.live.hide()
        for control in (self.undo,self.redo,self.write):
            control.hide()
        for button in self.findChildren(QPushButton):
            button.setAutoDefault(False)
        self.saved.connect(self._finished)
        self.verified.connect(self._live_result)
        self.right.updateRequest.connect(lambda *_:self._place_choices())
        if document:
            self._attach(document)
        self._compare()

    def offer_live(self,read,valid):
        self._read_live,self._live_valid=read,valid
        self.live.show()
        self.note='这是原始预览。核对后才能进入工作区草稿。'
        self._actions()

    def _load_live(self):
        if self.busy or not self._read_live:
            return
        if not self._live_valid():
            self._live_result(None,'项目或文件选择已变化。请关闭后重新生成预览。')
            return
        self.busy=True
        self.live.setEnabled(False)
        self._actions()

        def work():
            try:
                doc,reason=self._read_live()
            except Exception:
                doc,reason=None,'无法验证当前工作区。请关闭后重新生成预览。'
            self.verified.emit(doc,reason)
        self.parent().pool.submit(work)

    def _live_result(self,doc,reason):
        self.busy=False
        self.live.hide()
        if doc and self._live_valid():
            self.badge.setText('当前工作区 · 右侧可编辑')
            self.original.setText('原始预览')
            self._attach(doc)
            self._compare()
        else:
            self.note=reason or '文件选择已变化。请关闭后重新生成预览。'
            self._actions()

    def _attach(self,doc):
        self.doc=doc
        self._base,self._opening=_lines(doc.left),_lines(doc.right)
        self._refreshing=True
        try:
            self.left.setPlainText(doc.left)
            self.right.setPlainText(doc.right)
            self.right.setReadOnly(False)
        finally:
            self._refreshing=False
        if doc.base_exists:
            self.left.use_sources()
        self.right.use_sources()
        self.restore.setToolTip('只用左侧基准替换所选段，不改其他草稿。' if doc.base_exists else
                                '左侧没有此文件。采用左侧只清空草稿，不删除现有文件。')
        self.right.textChanged.connect(self._text_changed)
        self.right.undoAvailable.connect(self._actions)
        self.right.redoAvailable.connect(self._actions)
        for control in (self.undo,self.redo,self.write):
            control.show()
        QShortcut(QKeySequence.Save,self,activated=self._save)
        self._refresh_hunks()
        self.go(0)

    def _text(self):
        # QTextDocument.toPlainText normalizes NBSP; the raw editor is authoritative.
        return self.right.document().toRawText().replace('\u2029','\n')

    def _compare(self):
        self.compare.setChecked(True)
        self.original.setChecked(False)
        self.tabs.setCurrentWidget(self.pair)
        if self.doc:
            self.old_title.setText('基准提交  ·  '+self.doc.base if self.doc.base_exists
                                   else '新增文件 · 基准无此文件')
            eol='CRLF' if self.doc.eol=='\r\n' else 'LF'
            enc='UTF-8 BOM' if self.doc.bom else 'UTF-8'
            self.new_title.setText(f'右侧草稿（可编辑）  ·  {eol} / {enc}')
            self._fresh()
            self.right.setFocus()
        else:
            self.rows,self.blocks=patch_rows(self.raw.toPlainText())
            if not self.rows:
                self.compare.setEnabled(False)
                self._original()
                return
            self.old_title.setText('基准无此文件' if '--- /dev/null\n' in self.raw.toPlainText() else '改动前')
            self.new_title.setText('改动后')
            for i,pane in enumerate((self.left,self.right)):
                def display(row):
                    n,line=row[i*2:i*2+2]
                    signed=(('−','+')[i]) if n and row[-1] else ' '
                    return f'{n or "":>4}  {signed}  {line.rstrip(chr(13)+chr(10))}'
                pane.blockSignals(True)
                pane.setPlainText('\n'.join(map(display,self.rows)))
                pane.blockSignals(False)
            self.go(0)
        self._actions()

    def _original(self):
        self.compare.setChecked(False)
        self.original.setChecked(True)
        self.tabs.setCurrentWidget(self.raw)
        self._actions()

    def _text_changed(self):
        if self._refreshing:
            return
        self._timer.start()
        self._actions()

    def _fresh(self):
        if self._timer.isActive():
            self._refresh_hunks()

    def _refresh_hunks(self,line=None):
        self._timer.stop()
        self._refreshing=True
        try:
            bounded=self.right.blockCount()<=3501 and self.right.document().characterCount()<=_MAX+1
            text=self._text() if bounded else ''
            self._dirty=not bounded or text!=self.doc.right
            self._valid_draft=bounded and _plain(text) and len(text.encode('utf8'))<=_MAX
            self._draft=_lines(text) if self._valid_draft else []
            self.blocks,ops=merge_hunks(self._base,self._opening,self._draft) if self._valid_draft else ([],[])
            self._maps=_scroll_maps(ops,len(self._base),len(self._draft)) if self._valid_draft else ()
            if line is None:
                line=self.right.textCursor().blockNumber()
            self.block=self._find(1,line)
            self._pane_rows=[]
            for side,content in enumerate((self._base,self._draft)):
                marked=[(False,)]*(len(content)+1)
                for hunk in self.blocks:
                    n,m=self._span(hunk,side)
                    if n<m:
                        marked[n:m]=[(True,)]*(m-n)
                self._pane_rows.append(marked)
        finally:
            self._refreshing=False
        self._paint()

    def _span(self,hunk,side):
        return hunk[side*4:side*4+2] if self.doc else hunk[:2]

    def _find(self,side,line):
        spans=[self._span(h,side) for h in self.blocks]
        exact=next((i for i,(n,m) in enumerate(spans) if n<=line<m),-1)
        if exact>=0:
            return exact
        return next((i for i,(n,m) in enumerate(spans) if n==m==line),-1)

    def _picked(self,side,line=None):
        if not self.compare.isChecked() or self._refreshing or self._timer.isActive():
            return
        pane=(self.left,self.right)[side]
        selected=self._find(side,pane.textCursor().blockNumber() if line is None else line)
        if selected!=self.block:
            self.block=selected
            self._paint()

    def go(self,index):
        self._fresh()
        if self.blocks:
            self.block=index%len(self.blocks)
            hunk=self.blocks[self.block]
            self._syncing=True
            try:
                for side,pane in enumerate((self.left,self.right)):
                    first=self._span(hunk,side)[0]
                    pane.verticalScrollBar().setValue(max(0,first-4))
            finally:
                self._syncing=False
        self._paint()

    def _sync(self,side):
        if self._syncing or self._refreshing or self._timer.isActive():
            return
        self._syncing=True
        try:
            source,target=(self.right,self.left) if side else (self.left,self.right)
            top=source.firstVisibleBlock().blockNumber()
            if top<0:
                return
            if self.doc:
                if not self._maps:
                    return
                table=self._maps[side]
                top=table[min(top,len(table)-1)]
            target.verticalScrollBar().setValue(top)
        finally:
            self._syncing=False
            self._place_choices()

    def _paint(self):
        for side,pane in enumerate((self.left,self.right)):
            n,m=self._span(self.blocks[self.block],side) if self.block>=0 else (-1,-1)
            pane.marks(self._pane_rows[side] if self.doc else self.rows,n,m)
        self._actions()

    def _place_choices(self):
        if not self.choices.isVisible() or self.block<0 or self.block>=len(self.blocks):
            return
        n=self._span(self.blocks[self.block],1)[0]
        cursor=QTextCursor(self.right.document())
        cursor.setPosition(self._position(n))
        local=self.right.cursorRect(cursor).center()
        center=self.gutter.mapFromGlobal(self.right.viewport().mapToGlobal(local)).y()
        y=max(4,min(center-self.choices.height()//2,
                    self.gutter.height()-self.choices.height()-4))
        if self.choices.y()!=y:
            self.choices.move(0,y)

    def _actions(self,*_):
        comparing=self.compare.isChecked()
        valid=self.block>=0 and self.block<len(self.blocks)
        self.location.setText(f'{self.block+1 if valid else "–"} / {len(self.blocks)} 处')
        self.location.setVisible(comparing)
        for control in (self.previous,self.following):
            control.setVisible(comparing and bool(self.blocks))
        self.gutter.setVisible(bool(self.doc and comparing))
        # While debounce runs there is deliberately no old actionable row.
        self.choices.setVisible(bool(self.doc and comparing and valid and not self.busy
                                     and not self._timer.isActive()))
        if not self.doc:
            self.status.setText('正在核对预览和当前工作区…' if self.busy else self.note)
            return
        self._place_choices()
        self.undo.setEnabled(self.right.document().isUndoAvailable() and not self.busy)
        self.redo.setEnabled(self.right.document().isRedoAvailable() and not self.busy)
        dirty=self.right.document().isModified() if self._timer.isActive() else self._dirty
        self.write.setEnabled(dirty and not self.busy)
        if self.busy:
            self.status.setText('正在核对文件和 Git 基线…')
            return
        if self.original.isChecked():
            self.status.setText('打开时的原始补丁，不含草稿。')
            return
        hint='右侧可直接编辑。点选差异或右键取用，确认保存前不会写文件。'
        if not self._valid_draft:
            hint='草稿超出限制或含不支持内容，暂不对比。请缩小草稿后再试。'
        elif not self.doc.base_exists:
            hint='左侧没有此文件；采用左侧只清空草稿，不删除文件。'
        if self.doc.staged:
            hint+=' 保存不改变 Git 暂存区。'
        self.status.setText(('草稿未保存 · ' if dirty else '')+hint)

    def _context(self,side,point):
        self._fresh()
        pane=(self.left,self.right)[side]
        clicked=self._find(side,pane.cursorForPosition(point).blockNumber())
        if clicked>=0:
            self.block=clicked
            self._paint()
        menu=pane.createStandardContextMenu(point)
        if self.doc and clicked>=0 and not self.busy:
            first=menu.actions()[0] if menu.actions() else None
            for label,choice in (('采用左侧',0),('采用右侧（打开时的内容）',1)):
                action=QAction(label,menu)
                action.triggered.connect(lambda _checked,c=choice:self._choose_context(side,point,c))
                menu.insertAction(first,action)
            menu.insertSeparator(first)
        menu.exec(pane.viewport().mapToGlobal(point))
        menu.deleteLater()

    def _choose_context(self,side,point,choice):
        self._fresh()
        pane=(self.left,self.right)[side]
        self.block=self._find(side,pane.cursorForPosition(point).blockNumber())
        self._choose(choice)

    def _position(self,line):
        doc=self.right.document()
        block=doc.findBlockByNumber(line)
        return block.position() if block.isValid() else doc.characterCount()-1

    def _choose(self,choice):
        self._fresh()
        if not self.doc or self.busy or not self.compare.isChecked() or self.block<0:
            return
        a,b,c,d,e,f=self.blocks[self.block]
        selected=self._base[a:b] if choice==0 else self._opening[c:d]
        if selected==self._draft[e:f]:
            return
        cursor=QTextCursor(self.right.document())
        cursor.setPosition(self._position(e))
        cursor.setPosition(self._position(f),QTextCursor.KeepAnchor)
        self._refreshing=True
        try:
            cursor.beginEditBlock()
            cursor.insertText(''.join(selected))
            cursor.endEditBlock()
        finally:
            self._refreshing=False
        self._refresh_hunks(e)

    def _undo(self,redo):
        self._fresh()
        line=self._span(self.blocks[self.block],1)[0] if self.block>=0 else None
        (self.right.redo if redo else self.right.undo)()
        self._refresh_hunks(line)

    def _save(self):
        if self.busy or not self.doc or not self.write.isEnabled():
            return
        draft=self._text()
        if draft==self.doc.right:
            self._dirty=False
            self.right.document().setModified(False)
            self._actions()
            return
        if not _plain(draft) or len(draft.encode('utf8'))>_MAX:
            QMessageBox.warning(self,'未保存','草稿超出限制或包含不支持的字符、敏感内容。')
            return
        self._compare()
        detail=('草稿为空，将清空文件内容，但保留文件，不删除。' if not draft else
                '将右侧草稿写入这个文件，覆盖工作区中的内容。')
        if not _ask(self,'保存工作区文件？',
                    self.path+'\n\n'+detail+'Git 暂存区保持不变，原审查预览将失效。'):
            return
        self.busy=True
        self._actions()
        self.setEnabled(False)

        def save():
            try:
                save_draft(self.doc,draft)
            except (OSError,ValueError,RuntimeError) as exc:
                self.saved.emit(str(exc) if isinstance(exc,ValueError) else '保存失败，请检查文件权限后重试。')
            except Exception:
                self.saved.emit('保存发生异常，请重新核对文件。')
            else:
                self.saved.emit(None)
        self.parent().pool.submit(save)

    def _finished(self,error):
        self.busy=False
        self.setEnabled(True)
        self._actions()
        if error:
            QMessageBox.warning(self,'未保存',error)
            return
        parent=self.parent()
        parent.plan=None
        parent.latest=None
        parent.lastreport=''
        self.accept()
        parent.refresh()

    def reject(self):
        if self.busy:
            return
        if (self.doc and self.right.document().isModified() and self._text()!=self.doc.right
                and not _ask(self,'放弃草稿？','关闭后将丢失未保存的编辑和还原。')):
            return
        super().reject()
