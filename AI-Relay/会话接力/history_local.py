"""Read local user inputs, never assistant output, tool results or attachment bodies."""
import io
import json
import os
import re
import sqlite3
import sys
from collections import defaultdict
from contextlib import closing
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / 'vendor'))
import zstandard

HOME = Path.home()
CODEX = HOME / '.codex'
CLAUDE = HOME / '.claude'
WB = HOME / '.workbuddy'
QODER = Path(os.environ['APPDATA']) / 'com.qoder.app.stable' / 'main.sqlite'


def query(path, sql):
    with closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('pragma query_only=on')
        return db.execute(sql).fetchall()


def records(path, needle=None):
    if not path.exists() and path.suffix == '.jsonl':
        path = Path(str(path) + '.zst')
    with path.open('rb') as raw:
        stream = raw
        if path.suffix == '.zst':
            stream = io.BufferedReader(zstandard.ZstdDecompressor().stream_reader(raw))
        for line in stream:
            if needle and needle not in line[:650]:
                continue
            try:
                yield json.loads(line)
            except json.JSONDecodeError:
                if line.endswith(b'\n'):
                    raise  # A partial last line can be an active writer.


def clean(text):
    text = text.strip()
    if text.startswith('<codex_internal_context source="user_goal"'):
        match = re.search(r'User set the goal: "(.*?)"\s*User set goal status:', text, re.S)
        return match[1] if match else ''
    if text.startswith('<send_user_message_question_reply>'):
        try:
            pairs = json.loads(text.split('>', 1)[1].split('</send_user_message_question_reply>')[0])
            return ' '.join(p.get('question', '') + ' ' + str(p.get('answer', '')) for p in pairs)
        except (ValueError, AttributeError):
            return ''
    if text.startswith(('# AGENTS.md instructions', '<environment_context>', '<turn_aborted>',
                        '<subagent_', '<permissions instructions>', '<local-command-', '<command-name>',
                        '<task-notification>', '<system-reminder', '<skill>', '<image name=',
                        '<collaboration_mode>', '<codex_internal_context', '<goal_context>', '<external_browser_tabs>')):
        return ''
    text = re.sub(r'<ide_(opened_file|selection)>.*?</ide_\1>|</?external_goal_objective>|</?image>', '', text, flags=re.S)
    text = re.split(r'#+ *My request for Codex:?', text, flags=re.I)[-1]
    return re.sub(r'\s+', ' ', text).strip()


def load():
    rows, issues, imports = defaultdict(list), [], defaultdict(int)

    def add(key, cwd, stamp, text):
        text = clean(text or '')
        if not text:
            return
        when = (datetime.fromisoformat(stamp).astimezone() if isinstance(stamp, str)
                else datetime.fromtimestamp(stamp / 1000))
        folder = (cwd or '').removeprefix('\\\\?\\').replace('/', '\\')
        rows[key].append((when.strftime('%Y-%m-%d %H:%M:%S'), folder, text))

    def codex():
        for sid, path, cwd in query(CODEX / 'state_5.sqlite',
                "select id,rollout_path,cwd from threads where source not like '%subagent%'"):
            try:
                for msg in records(Path(path), b'"role":"user"'):
                    part = msg.get('payload', {})
                    if msg.get('type') != 'response_item' or part.get('role') != 'user':
                        continue
                    for item in part['content']:
                        if item['type'] == 'input_text':
                            add(('Codex', sid), cwd, msg['timestamp'], item['text'])
            except (OSError, ValueError, zstandard.ZstdError) as exc:
                issues.append('Codex ' + sid[:8] + ' ' + type(exc).__name__)

    def claude():
        h = CLAUDE / 'history.jsonl'
        if h.exists():
            for msg in records(h):
                add(('Claude', msg['sessionId']), msg.get('project'), msg['timestamp'], msg['display'])
        for path in (CLAUDE / 'projects').glob('*/*.jsonl'):
            key = 'Claude', path.stem
            seen = {s for t, p, s in rows.get(key, [])}
            for msg in records(path, b'"user"'):
                if msg.get('type') != 'user' or msg.get('isMeta') or msg.get('isSidechain'):
                    continue
                parts = msg['message']['content']
                text = parts if isinstance(parts, str) else ' '.join(x['text'] for x in parts if x['type'] == 'text')
                if clean(text) not in seen:
                    add(key, msg.get('cwd'), msg['timestamp'], text)

    def workbuddy():
        files = {p.stem: p for p in (WB / 'projects').glob('*/*.jsonl')}
        for sid, cwd in query(WB / 'workbuddy.db', 'select id,cwd from sessions where deleted_at is null'):
            if sid not in files:
                issues.append('WorkBuddy ' + sid[:8] + ' 无文件')
                continue
            for msg in records(files[sid], b'"user"'):
                if msg.get('role') != 'user':
                    continue
                for item in msg['content']:
                    for text in re.findall('<user_query>(.*?)</user_query>', item.get('text', ''), re.S):
                        add(('WorkBuddy', sid), cwd, msg['timestamp'], text)

    def qoder():
        skipped = set()
        for sid, cwd, t, payload, origin, source in query(QODER, """
              select session_id,cwd,m.created_at,payload_json,json_extract(extra_json,'$.importedFrom'),m.source
              from chat_sessions s join chat_session_messages m using(session_id)
              where m.role='user' and s.deleted_at is null order by m.created_at"""):
            if origin and source == 'cli-import':
                if sid not in skipped:
                    skipped.add(sid)
                    imports[origin] += 1
                continue
            parts = json.loads(payload)['parts']
            add(('Qoder', sid), cwd, t, ' '.join(x.get('text', '') for x in parts if x.get('type') == 'text'))

    for reader in (workbuddy, qoder, claude, codex):
        try:
            reader()
        except Exception as exc:
            issues.append(reader.__name__ + ' ' + type(exc).__name__)
    return {k: sorted(v) for k, v in rows.items()}, issues, dict(imports)
