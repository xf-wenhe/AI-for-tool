import 'dart:async';
import 'dart:convert';
import 'dart:io';

typedef Json = Map<String, dynamic>;

abstract class MemoryApi {
  Future<dynamic> call(String method, [Json params = const {}]);
}

/// An app-scoped, stdin/stdout-only child. Each request yields exactly one line.
/// No TCP server, disk cache of responses, or global process is introduced.
class _LocalPipe {
  final Process process;
  final StreamIterator<String> lines;
  final StreamSubscription<List<int>> errors;
  bool _terminated = false;

  _LocalPipe(this.process)
      : lines = StreamIterator(process.stdout
            .transform(utf8.decoder)
            .transform(const LineSplitter())),
        errors = process.stderr.listen((_) {}, onError: (Object _) {}) {
    // Broken child stdin can report an asynchronous sink error even before
    // the next flush; observe it so a crashed child does not crash Flutter.
    unawaited(process.stdin.done
        .then<void>((_) {}, onError: (Object _, StackTrace __) {}));
  }

  Future<Json> request(String method, Json params) async {
    if (_terminated) throw StateError('本机服务已关闭');
    process.stdin.add(
        utf8.encode('${jsonEncode({'method': method, 'params': params})}\n'));
    await process.stdin.flush();
    if (!await lines.moveNext()) {
      throw StateError('本机服务未返回完整数据。请刷新后重试。');
    }
    final decoded = jsonDecode(lines.current);
    if (decoded is! Map<String, dynamic> || decoded['ok'] is! bool) {
      throw StateError('本机服务返回格式不正确。请刷新后重试。');
    }
    return decoded;
  }

  /// Never reuse a timed-out/failed transport: the next line might belong to
  /// the previous operation. A write is never replayed automatically.
  Future<void> stop({required bool immediate}) async {
    if (_terminated) return;
    _terminated = true;
    if (immediate) process.kill();
    try {
      await process.stdin.close();
    } catch (_) {}
    if (!immediate) {
      try {
        await process.exitCode.timeout(const Duration(seconds: 2));
      } on TimeoutException {
        process.kill();
      }
    }
    try {
      await lines.cancel();
    } catch (_) {}
    await errors.cancel();
  }
}

class LocalApi implements MemoryApi {
  final String? root;
  final Duration regularTimeout;
  final Duration syncTimeout;
  final Duration idleTimeout;
  LocalApi(
      {this.root,
      this.regularTimeout = const Duration(seconds: 30),
      this.syncTimeout = const Duration(seconds: 180),
      this.idleTimeout = const Duration(seconds: 45)});

  _LocalPipe? _warm;
  final _long = <_LocalPipe>{};
  Future<void> _tail = Future<void>.value();
  bool _closed = false;
  Timer? _idle;

  String findRoot() {
    for (final start in [
      root,
      Platform.environment['DEVMEMORY_ROOT'],
      File(Platform.resolvedExecutable).parent.path,
      Directory.current.path
    ]) {
      if (start == null || start.isEmpty) continue;
      var d = Directory(start).absolute;
      for (var i = 0; i < 12; i++) {
        if (File('${d.path}${Platform.pathSeparator}devmemory_cli.py')
            .existsSync()) return d.path;
        if (d.parent.path == d.path) break;
        d = d.parent;
      }
    }
    throw StateError('找不到本机 DevMemory 项目目录。请通过启动脚本打开，或恢复 devmemory_cli.py。');
  }

  Future<_LocalPipe> _start() async {
    final dir = findRoot();
    final bundled = File(
        '$dir${Platform.pathSeparator}runtime${Platform.pathSeparator}python.exe');
    final bundledWindowless = File(
        '$dir${Platform.pathSeparator}runtime${Platform.pathSeparator}pythonw.exe');
    final py = Platform.environment['DEVMEMORY_PYTHON'] ??
        (bundledWindowless.existsSync()
            ? bundledWindowless.path
            : bundled.existsSync()
                ? bundled.path
                : (Platform.isWindows ? 'pythonw' : 'python'));
    return _LocalPipe(await Process.start(py, ['-B', 'devmemory_cli.py', 'rpc'],
        workingDirectory: dir,
        runInShell: false,
        environment: {
          ...Platform.environment,
          'PYTHONIOENCODING': 'utf-8',
          'PYTHONUTF8': '1'
        }));
  }

  dynamic _result(Json response) {
    if (response['ok'] != true) {
      throw StateError(response['error'] is Map
          ? (response['error']['message']?.toString() ?? '操作失败')
          : (response['error']?.toString() ?? '操作失败'));
    }
    return response['result'];
  }

  Future<dynamic> _normal(String method, Json params) async {
    if (_closed) throw StateError('本机服务已关闭');
    _idle?.cancel();
    final pipe = _warm ??= await _start();
    late final Json response;
    try {
      response = await pipe.request(method, params).timeout(regularTimeout);
    } on TimeoutException {
      _warm = null;
      await pipe.stop(immediate: true);
      throw StateError('本机操作超时，刷新确认操作状态后再重试。');
    } catch (_) {
      _warm = null;
      await pipe.stop(immediate: true);
      rethrow;
    }
    // Close idle child without leaving a daemon. No response cache is held.
    _idle = Timer(idleTimeout, () {
      if (identical(_warm, pipe)) {
        _warm = null;
        unawaited(pipe.stop(immediate: false));
      }
    });
    // Valid application errors do not corrupt the transport or trigger retry.
    return _result(response);
  }

  Future<dynamic> _dedicated(String method, Json params) async {
    if (_closed) throw StateError('本机服务已关闭');
    final pipe = await _start();
    _long.add(pipe);
    try {
      if (_closed) throw StateError('本机服务已关闭');
      return _result(await pipe.request(method, params).timeout(syncTimeout));
    } on TimeoutException {
      await pipe.stop(immediate: true);
      throw StateError('同步尚未完成或已超时，刷新确认状态后再重试。');
    } finally {
      _long.remove(pipe);
      await pipe.stop(immediate: false);
    }
  }

  @override
  Future<dynamic> call(String method, [Json params = const {}]) {
    if (_closed) return Future.error(StateError('本机服务已关闭'));
    // Snapshot parameters before queueing; callers may reuse a mutable map.
    // JSON roundtrip is small and ensures nested filters remain immutable.
    final snapshot = jsonDecode(jsonEncode(params)) as Json;
    if (method == 'sync') return _dedicated(method, snapshot);
    final next = _tail.then((_) => _normal(method, snapshot));
    _tail = next.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return next;
  }

  Future<void> close() async {
    if (_closed) return;
    _closed = true;
    _idle?.cancel();
    // Complete the in-flight request; never start a queued operation after close.
    await _tail;
    _idle?.cancel();
    final pipe = _warm;
    _warm = null;
    if (pipe != null) await pipe.stop(immediate: false);
    // Dedicated sync has its own EOF/timeout; terminate only when explicitly
    // closing the application (no background daemon is left behind).
    for (final active in _long.toList()) {
      await active.stop(immediate: true);
    }
  }
}
