"""Flutter machine event parser and change-based regression selection."""
import json
import re
import shutil
import time
from pathlib import Path
from urllib.parse import unquote
from relay_platform import WINDOWS, which_tool
from jobs import git, history, local_file, mask, previous, run, save, snapshot

SUITES = ['自动匹配', 'Phone Mode', '信号与裁剪恢复', '全部 Flutter 测试', '上次失败']
PHONE = ('phone_mode', 'remote_crop')
SIGNAL = ('phone_mode_signal_recovery', 'phone_mode_crop_restore', 'phone_mode_session_lifecycle')


def candidates(root, snap, suite):
    if not (root / 'pubspec.yaml').is_file() or not (root / '.dart_tool/package_config.json').is_file():
        raise ValueError('需要已完成依赖初始化的 Flutter 项目。不会自动切换平台或升级依赖。')
    all_tests = sorted(p.relative_to(root).as_posix() for p in (root / 'test').rglob('*_test.dart'))
    basis = suite
    changes = snap['files']
    if suite == SUITES[4]:
        old = next((r for r in previous(history(root, snap['branch'], 'tests')) if not r['stale']), None)
        if not old or not old['failures']:
            raise ValueError('上次未记录失败用例。')
        selected = sorted({x['path'] for x in old['failures']})
        if any(p not in all_tests for p in selected):
            raise ValueError('部分失败用例无法定位，请运行原测试集。')
    elif suite == SUITES[3]:
        selected = all_tests
    elif suite in SUITES[1:3]:
        keys = PHONE if suite == SUITES[1] else SIGNAL
        selected = [x for x in all_tests if Path(x).name.startswith(keys)]
    elif suite == SUITES[0]:
        basis = '未提交改动'
        if not changes:
            basis = '最近提交 ' + snap['head'][:10]
            changes = git(root, 'diff-tree', '--root', '-m', '--no-commit-id', '--name-only',
                          '-r', '-z', snap['head']).strip('\0').split('\0')
        phone = any(any(token in name for token in PHONE) for name in changes)
        stems = {Path(name).stem.removesuffix('_test') for name in changes if name.endswith('.dart')}
        selected = []
        for path in all_tests:
            name = Path(path).stem
            if (phone and name.startswith(PHONE)) or any(name.startswith(stem + '_') for stem in stems):
                selected.append(path)
                continue
            content = local_file(root, path).read_text(encoding='utf8', errors='replace')
            if any('/' + stem + '.dart' in content for stem in stems):
                selected.append(path)
        if not selected:
            raise ValueError('没有匹配的测试。请手动选择测试集，未判定通过。')
    else:
        raise ValueError('未知测试集')
    if not selected:
        raise ValueError('测试集为空')
    for path in selected:
        local_file(root, path)
        if not re.fullmatch(r'test/[\w./-]+_test\.dart', path):
            raise ValueError('测试文件名含不支持的命令行字符 ' + path)
    return selected, basis


def parse(text, files):
    suites, tests, errors, outcomes = {}, {}, {}, {}
    done = False
    diagnostics = []
    for line in text.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            diagnostics.append(line)
            continue
        if not isinstance(event, dict):
            continue
        kind = event.get('type')
        if kind == 'suite':
            suite = event['suite']
            name = unquote(suite.get('path') or '').replace('\\', '/')
            suites[suite['id']] = next((p for p in files if name == p or name.endswith('/' + p)), name)
        elif kind == 'testStart':
            item = event['test']
            tests[item['id']] = (suites.get(item['suiteID'], ''), item['name'])
        elif kind == 'error':
            errors.setdefault(event['testID'], []).append(mask(event.get('error', '') + '\n' + event.get('stackTrace', ''))[:2200])
        elif kind == 'testDone':
            tid = event['testID']
            if event['result'] != 'success' or tid in errors:
                outcomes[tid] = 'failed'
            elif not event.get('hidden'):
                outcomes[tid] = 'skipped' if event.get('skipped') else 'passed'
        elif kind == 'done':
            done = event.get('success') is True
    for tid in errors:
        outcomes[tid] = 'failed'
    failed = []
    for tid, state in outcomes.items():
        if state == 'failed':
            path, name = tests.get(tid, ('', '未定位'))
            failed.append(dict(path=path, name=mask(name), error='\n'.join(errors.get(tid, []))))
    skipped_cases = [mask('  '.join(tests.get(tid, ('', '未定位'))))
                     for tid, state in outcomes.items() if state == 'skipped']
    return dict(passed=list(outcomes.values()).count('passed'), failures=failed, done=done, skipped_cases=skipped_cases,
                skipped=list(outcomes.values()).count('skipped'), missing=sorted(set(files)-set(suites.values())),
                diagnostic=mask('\n'.join(diagnostics[-12:]))[-1500:])


def regression(root, suite, notify=print, cancel=None):
    before = snapshot(root)
    files, basis = candidates(root, before, suite)
    flutter = (shutil.which('flutter.bat') if WINDOWS else None) or which_tool('flutter')
    if not flutter or (WINDOWS and re.search(r'[&|<>^%!()]', flutter)):
        raise RuntimeError('未找到可安全调用的 Flutter SDK')
    args = ['test', '--no-pub', '--machine', '--concurrency=4']
    paths = ['test'] if suite == SUITES[3] else files
    if WINDOWS and sum(len(x)+3 for x in paths) > 7400:
        raise ValueError('测试路径超过 Windows 批处理长度，请选择全部 Flutter 测试。')
    notify(f'{basis}，已选 {len(files)} 个文件。正在运行 Flutter 测试…')
    start = time.monotonic()
    code, stdout, stderr = run(root, [flutter, *args, *paths], check=False, timeout=1800, cancel=cancel)
    stats = parse(stdout, files)
    stale = snapshot(root)['fingerprint'] != before['fingerprint']
    ok = not (code or stale or stats['failures'] or stats['missing']) and stats['done'] and stats['passed'] > 0
    location = history(root, before['branch'], 'tests')
    old = next((x for x in previous(location) if x['files'] == files and not x['stale']
                and (x['done'] or x['failures'])), None)
    status = '已过期' if stale else '通过' if ok else '失败' if stats['failures'] else '未完成'
    report = [f"回归{status}    通过 {stats['passed']}    失败 {len(stats['failures'])}    跳过 {stats['skipped']}",
              f"{root}    {before['branch']}    {before['head'][:12]}",
              f"{basis}    {len(files)} 个文件    {time.monotonic()-start:.1f} 秒    退出码 {code}"]
    if stale:
        report.append('运行期间代码发生变化，请重新执行。')
    if old and not stale:
        last = {(f['path'], f['name']) for f in old['failures']}
        now = {(f['path'], f['name']) for f in stats['failures']}
        report.append(f"同分支同测试集上次执行 {old['time']}，新增失败 {len(now-last)}，持续失败 {len(now & last)}")
    if stats['skipped_cases']:
        report.append('跳过的测试\n' + '\n'.join(stats['skipped_cases']))
    if stats['missing']:
        report.append('未收到测试文件事件\n' + '\n'.join(stats['missing']))
    for issue in stats['failures']:
        report.append(f"\n{issue['path']}  {issue['name']}\n{issue['error']}")
    if not ok:
        report.extend([stats['diagnostic'], mask(stderr)[-2000:]])
    report += ['', '测试范围按文件匹配，未覆盖的改动仍需核对。', 'flutter ' + ' '.join(args + paths), *files]
    data = dict(**stats, snapshot=before, files=files, stale=stale, ok=ok, exit_code=code, basis=basis)
    text = '\n'.join(report)
    return text, save(location, data, text)
