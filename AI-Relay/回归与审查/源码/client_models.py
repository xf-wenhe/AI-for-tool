"""Read-only desktop model hints, never dispatch settings or credentials."""
import re
import json
import os
import stat
import sqlite3
import time
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Snapshot:
    model: str = '未提供'
    effort: str = '未提供'
    source: str = '未找到本机会话'
    catalog: tuple = ()  # (display name, ID) pairs, informational only
    catalog_source: str = ''


def _level(value):
    return value if isinstance(value, str) and re.fullmatch(r'[a-zA-Z0-9_-]{1,20}', value) else '未提供'


def _recent_snapshot(api: str, path: Path) -> Snapshot:
    """Project only the newest unambiguous local model; never read message bodies."""
    if api == 'qoder_desktop':
        query = """SELECT substr(model,1,161), NULL, updated_at FROM chat_sessions
                   WHERE deleted_at IS NULL AND archived=0 AND session_kind='standard'
                     AND origin_session_id IS NULL AND owner_session_id IS NULL"""
    elif api == 'workbuddy_desktop':
        query = """SELECT substr(model,1,161), substr(thought_level,1,21), updated_at FROM sessions
                   WHERE deleted_at IS NULL AND coalesce(is_background_automation,0)=0
                     AND coalesce(is_playground,0)=0"""
    else:
        return Snapshot(source='此客户端未提供本机记录')
    try:
        if not path.is_file():
            return Snapshot(source='未找到客户端本机库')
        with closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True, timeout=.12)) as db:
            db.execute('PRAGMA query_only=ON')
            db.execute('PRAGMA trusted_schema=OFF')
            deadline = time.monotonic() + .25
            db.set_progress_handler(lambda: time.monotonic() > deadline, 2000)
            db.execute('BEGIN')
            rows = db.execute(query + ' ORDER BY updated_at DESC LIMIT 2').fetchall()
            if not rows:
                return Snapshot()
            model, effort, updated = rows[0]
            if updated is None or (len(rows) == 2 and rows[1][2] == updated):
                return Snapshot(source='最近会话不唯一')
            if not isinstance(model, str) or not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9:./_+-]{0,149}', model):
                return Snapshot(source='最近会话未提供可显示的型号')
            if api == 'workbuddy_desktop':
                return Snapshot(model, _level(effort), '本机最近会话')
            # Qoder stores a model preference, not necessarily the last turn's actual effort.
            try:
                prefs = db.execute("""SELECT substr(reasoning_effort,1,21) FROM chat_model_preferences
                                      WHERE model_key=? AND visible=1 LIMIT 2""", (model,)).fetchall()
            except sqlite3.OperationalError:
                prefs = []
            level = _level(prefs[0][0]) if len(prefs) == 1 else '未提供'
            return Snapshot(model, level, '本机最近会话 · 强度为该型号本机偏好' if level != '未提供'
                            else '本机最近会话 · 无明确强度偏好')
    except (OSError, ValueError, sqlite3.Error):
        return Snapshot(source='本机库繁忙或版本不兼容')


_CACHE_FILE = re.compile(r'acc-product-config-v3-\d+-[0-9a-fA-F-]{36}\.json\Z')
_MODEL_ID = re.compile(r'[a-zA-Z0-9][a-zA-Z0-9:./_+-]{0,149}\Z')


def _entry_ok(path, directory=False):
    st = path.lstat()
    return (stat.S_ISDIR(st.st_mode) if directory else stat.S_ISREG(st.st_mode)) and not (
        getattr(st,'st_file_attributes',0) & getattr(stat,'FILE_ATTRIBUTE_REPARSE_POINT',1024))


def _workbuddy_catalog(folder):
    # This is WorkBuddy's generated product catalog, **not** the static bundled CLI
    # defaults, an account entitlement, a request override or the current selection.
    try:
        if not _entry_ok(folder,True):
            return ()
        with os.scandir(folder) as files:
            newest = None
            for i, item in enumerate(files):
                if i >= 1024:
                    return ()   # do not pick an arbitrary partial directory result
                if _CACHE_FILE.fullmatch(item.name):
                    path=Path(item.path)
                    if _entry_ok(path):
                        st=path.stat()
                        if not newest or st.st_mtime_ns>newest[0]:
                            newest=(st.st_mtime_ns,path,st.st_size)
        if not newest or not 0<newest[2]<=2_097_152 or not -300<=time.time()-newest[0]/1e9<=7*86400:
            return ()
        with newest[1].open('rb') as f:
            raw=f.read(2_097_153)
        if len(raw)>2_097_152:
            return ()
        data=json.loads(raw)
        if not isinstance(data,dict) or data.get('productName')!='WorkBuddy' or data.get('dataFolderName')!='.workbuddy':
            return ()
        models=data.get('models'); agents=data.get('agents')
        if not isinstance(models,list) or len(models)>1024 or not isinstance(agents,list) or len(agents)>256:
            return ()
        menus=[a.get('models') for a in agents if isinstance(a,dict) and a.get('name')=='cli']
        if len(menus)!=1 or not isinstance(menus[0],list) or len(menus[0])>256:
            return ()
        names={}
        for m in models:
            if not isinstance(m,dict) or m.get('enabled') is False or m.get('disabled') is True or m.get('visible') is False or m.get('hidden') is True:
                continue
            k,n=m.get('id'),m.get('name')
            if isinstance(k,str) and _MODEL_ID.fullmatch(k) and isinstance(n,str) and n==n.strip() and 0<len(n)<=80 and n.isprintable():
                names[k]=n
        return tuple(dict.fromkeys((names[k],k) for k in menus[0] if isinstance(k,str) and k in names))
    except (OSError,UnicodeError,ValueError,TypeError,RecursionError):
        return ()


def _qoder_catalog(path):
    # Visible local preference keys only; not the complete server list or BYOK secrets.
    try:
        if not _entry_ok(path):
            return ()
        with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True,timeout=.08)) as db:
            db.execute('PRAGMA query_only=ON')
            db.execute('PRAGMA trusted_schema=OFF')
            deadline=time.monotonic()+.15
            db.set_progress_handler(lambda: time.monotonic()>deadline,1000)
            rows=db.execute('SELECT model_key FROM chat_model_preferences WHERE visible=1 '
                            "AND typeof(model_key)='text' AND length(model_key) BETWEEN 1 AND 150 "
                            'ORDER BY model_key LIMIT 128').fetchall()
            return tuple(dict.fromkeys((k,k) for (k,) in rows if _MODEL_ID.fullmatch(k)))
    except (OSError,ValueError,sqlite3.Error):
        return ()


def read_snapshot(api: str, path: Path) -> Snapshot:
    snap=_recent_snapshot(api,path)
    if api=='workbuddy_desktop':
        catalog=_workbuddy_catalog(path.parent/'cache')
        source='WorkBuddy 本机产品目录缓存'
    elif api=='qoder_desktop':
        catalog=_qoder_catalog(path)
        source='Qoder 可见的本机偏好（非完整目录）'
    else:
        return snap
    return Snapshot(snap.model,snap.effort,snap.source,catalog,source if catalog else '')
