import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'api.dart';

void main() => runApp(MemoryApp(api: LocalApi()));
const kinds = {
  'bug': '缺陷',
  'failure': '失败经验',
  'rule': '规则',
  'requirement': '需求',
  'preference': '偏好',
  'environment': '环境',
  'review': '审查',
  'map': '项目地图'
};
const kindIcons = {
  'bug': Icons.bug_report_outlined,
  'failure': Icons.warning_amber_rounded,
  'rule': Icons.rule_folder_outlined,
  'requirement': Icons.checklist_rounded,
  'preference': Icons.favorite_border_rounded,
  'environment': Icons.computer_outlined,
  'review': Icons.fact_check_outlined,
  'map': Icons.map_outlined
};
String value(dynamic x) => x == null ? '' : x.toString();
List<Json> records(dynamic x) => x is List
    ? x.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
    : [];
Json obj(dynamic x) => x is Map ? Map<String, dynamic>.from(x) : {};
String pretty(dynamic v) => v is Map
    ? v.entries.map((e) => '${e.key}：${pretty(e.value)}').join('\n')
    : v is List
        ? v.map(pretty).join('\n')
        : value(v);

class MemoryApp extends StatefulWidget {
  final MemoryApi api;
  const MemoryApp({super.key, required this.api});
  @override
  State<MemoryApp> createState() => _MemoryAppState();
}

class _MemoryAppState extends State<MemoryApp> {
  ThemeMode mode = ThemeMode.system;
  @override
  void dispose() {
    final api = widget.api;
    if (api is LocalApi) unawaited(api.close());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'DevMemory · 开发记忆库',
      themeMode: mode,
      theme: theme(Brightness.light),
      darkTheme: theme(Brightness.dark),
      home: Workbench(
          api: widget.api,
          mode: mode,
          onMode: (m) => setState(() => mode = m)));
  ThemeData theme(Brightness b) {
    final color =
        ColorScheme.fromSeed(seedColor: const Color(0xff4263eb), brightness: b);
    return ThemeData(
        useMaterial3: true,
        colorScheme: color,
        fontFamily: 'Microsoft YaHei UI',
        scaffoldBackgroundColor: b == Brightness.light
            ? const Color(0xfff3f5f9)
            : const Color(0xff101218),
        dividerTheme:
            DividerThemeData(color: color.outlineVariant.withOpacity(.6)),
        inputDecorationTheme: InputDecorationTheme(
            filled: true,
            fillColor: color.surface,
            border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: color.outlineVariant)),
            enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: color.outlineVariant))));
  }
}

String insightFieldName(String field) =>
    const {
      'candidates': '候选证据',
      'verification': '核验证据',
      'failures': '失败证据',
      'records': '全部记录',
      'sessions': '会话',
      'evidence': '依据'
    }[field] ??
    field;

class InsightEntry extends StatelessWidget {
  final dynamic value;
  final void Function(String parent, String field) onDetail;
  const InsightEntry({super.key, required this.value, required this.onDetail});
  @override
  Widget build(BuildContext context) {
    final row = obj(value);
    final fields = obj(row.remove('_detail_fields'));
    final key = row.remove('_entry_key');
    return Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SelectableText(value is Map ? pretty(row) : pretty(value)),
          if (key is String && fields.isNotEmpty)
            Wrap(spacing: 8, runSpacing: 2, children: [
              for (final field in fields.entries)
                OutlinedButton(
                    onPressed: field.value is num && field.value > 0
                        ? () => onDetail(key, field.key)
                        : null,
                    child:
                        Text('${insightFieldName(field.key)} (${field.value})'))
            ])
        ]));
  }
}

class InsightPager extends StatefulWidget {
  final MemoryApi api;
  final String project, section, title;
  final String? parent, field, expectedRevision;
  const InsightPager(
      {super.key,
      required this.api,
      required this.project,
      required this.section,
      required this.title,
      this.parent,
      this.field,
      this.expectedRevision});
  @override
  State<InsightPager> createState() => _InsightPagerState();
}

class _InsightPagerState extends State<InsightPager> {
  static const pageSize = 20;
  Json data = {};
  String error = '';
  bool loading = true;
  int offset = 0, revision = 0;
  String? snapshot;
  @override
  void initState() {
    super.initState();
    snapshot = widget.expectedRevision;
    load(0);
  }

  Future<void> load(int next) async {
    final ticket = ++revision;
    setState(() {
      loading = true;
      error = '';
    });
    try {
      final result = obj(await widget.api.call('insights', {
        'project': widget.project,
        'view': 'page',
        'section': widget.section,
        'offset': next,
        'limit': pageSize,
        if (widget.parent != null) 'parent': widget.parent,
        if (widget.field != null) 'field': widget.field,
        if (snapshot != null) 'expected_revision': snapshot
      }));
      if (!mounted || revision != ticket) return;
      if (result['total'] is! num ||
          result['items'] is! List ||
          result['revision'] is! String) {
        throw StateError('本机未返回完整分页数据');
      }
      setState(() {
        snapshot = result['revision'] as String;
        data = result;
        offset = next;
        loading = false;
      });
    } catch (e) {
      if (mounted && revision == ticket) {
        setState(() {
          data = {};
          error = e.toString().contains('insights_revision_changed')
              ? '资料已变化，刷新重看；旧分页已清空。'
              : '分页不可用，请刷新或关闭后重开。';
          loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final items = data['items'] is List ? data['items'] as List : const [];
    final total = (data['total'] as num?)?.toInt() ?? 0;
    return AlertDialog(
        title: Text(widget.title),
        content: SizedBox(
            width: 720,
            height: 540,
            child: Column(children: [
              if (loading) const LinearProgressIndicator(),
              if (error.isNotEmpty)
                Padding(padding: const EdgeInsets.all(8), child: Text(error)),
              Row(children: [
                Expanded(
                    child: Text(total == 0
                        ? '当前 0 条'
                        : '第 ${items.isEmpty ? 0 : offset + 1}–${offset + items.length} 条 / 共 $total 条')),
                IconButton(
                    tooltip: '上一页',
                    onPressed: loading || error.isNotEmpty || offset == 0
                        ? null
                        : () =>
                            load((offset - pageSize).clamp(0, total).toInt()),
                    icon: const Icon(Icons.chevron_left)),
                IconButton(
                    tooltip: '下一页',
                    onPressed: loading ||
                            error.isNotEmpty ||
                            offset + items.length >= total
                        ? null
                        : () => load(offset + pageSize),
                    icon: const Icon(Icons.chevron_right)),
                IconButton(
                    tooltip: '刷新',
                    onPressed: loading
                        ? null
                        : () {
                            snapshot = null;
                            load(0);
                          },
                    icon: const Icon(Icons.refresh))
              ]),
              Expanded(
                  child: items.isEmpty && !loading && error.isEmpty
                      ? const Center(child: Text('暂无证据'))
                      : ListView.separated(
                          itemCount: items.length,
                          separatorBuilder: (_, __) => const Divider(),
                          itemBuilder: (_, i) => InsightEntry(
                              value: items[i],
                              onDetail: (parent, field) {
                                showDialog<void>(
                                    context: context,
                                    builder: (_) => InsightPager(
                                        api: widget.api,
                                        project: widget.project,
                                        section: widget.section,
                                        title:
                                            '${widget.title} · ${insightFieldName(field)}',
                                        parent: parent,
                                        field: field,
                                        expectedRevision: snapshot));
                              })))
            ])),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context), child: const Text('关闭'))
        ]);
  }
}

class Workbench extends StatefulWidget {
  final MemoryApi api;
  final ThemeMode mode;
  final ValueChanged<ThemeMode> onMode;
  const Workbench(
      {super.key, required this.api, required this.mode, required this.onMode});
  @override
  State<Workbench> createState() => _WorkbenchState();
}

class _WorkbenchState extends State<Workbench> {
  final query = TextEditingController();
  final searchFocus = FocusNode();
  String page = 'home', project = '', kind = '', error = '';
  String filterFile = '', filterCommit = '';
  Json stats = {}, detail = {}, insights = {}, settings = {};
  List<Json> results = [];
  bool busy = false, detailBusy = false, actionBusy = false;
  String activeAction = '';
  int revision = 0, detailRevision = 0;
  Timer? debounce;
  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  void dispose() {
    query.dispose();
    searchFocus.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Future<void> reload() async {
    final id = ++revision;
    setState(() {
      busy = true;
      error = '';
    });
    try {
      final data = await widget.api.call('stats');
      if (!mounted || id != revision) return;
      Json? info;
      dynamic found;
      if (page == 'browse' || page == 'failure') {
        found =
            await widget.api.call(page == 'failure' ? 'failures' : 'search', {
          'query': query.text.trim(),
          'project': project,
          if (page != 'failure') 'kind': kind,
          if (filterFile.isNotEmpty) 'file': filterFile,
          if (filterCommit.isNotEmpty) 'commit': filterCommit,
          'limit': 100
        });
      }
      if (page == 'insights') {
        info = obj(await widget.api.call(
            'insights', {'project': project, 'view': 'dashboard', 'limit': 3}));
        if (!mounted || id != revision) return;
        final readyDashboard = info;
        setState(() {
          stats = obj(data);
          insights = {...readyDashboard, 'lifecycle': '生命周期仍在加载…'};
        });
        // Keep busy until the independent lifecycle request completes.
        try {
          info['lifecycle'] =
              await widget.api.call('lifecycle', {'project': project});
        } catch (_) {
          info['lifecycle'] = '生命周期暂不可用';
        }
      }
      if (page == 'settings') info = obj(await widget.api.call('settings'));
      if (!mounted || id != revision) return;
      setState(() {
        stats = obj(data);
        if (found != null) results = records(found);
        if (page == 'insights') insights = info ?? {};
        if (page == 'settings') settings = info ?? {};
        busy = false;
      });
    } catch (e) {
      if (mounted && id == revision) {
        setState(() {
          busy = false;
          error = e.toString();
        });
      }
    }
  }

  void navigate(String p, {String? nextKind, String? nextProject}) {
    debounce?.cancel();
    setState(() {
      page = p;
      detail = {};
      detailRevision++;
      if (nextKind != null) kind = nextKind;
      if (nextProject != null && nextProject != project) {
        filterFile = '';
        filterCommit = '';
        project = nextProject;
      }
      if (p != 'browse') {
        filterFile = '';
        filterCommit = '';
      }
    });
    reload();
  }

  void search(String q) {
    debounce?.cancel();
    if (page != 'browse' && page != 'failure') {
      setState(() {
        page = 'browse';
        detail = {};
        detailRevision++;
      });
    }
    // Invalidate a pending search immediately while the user is typing.
    revision++;
    debounce = Timer(const Duration(milliseconds: 220), reload);
  }

  Future<void> open(Json r) async {
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    final ticket = ++detailRevision;
    setState(() {
      detail = r;
      detailBusy = true;
    });
    bool current() => mounted && ticket == detailRevision;
    try {
      final d = obj(await widget.api.call('get', {'id': r['id']}));
      if (!current()) return;
      setState(() => detail = {...d});
      // Render each independently completed portion. Do not queue additional
      // work for a card the user has already closed or replaced.
      for (final request in <(String, String, Json)>[
        ('locator', 'evidence', {'id': r['id']}),
        ('lifecycle', 'lifecycle', {'id': r['id']}),
        ('related', 'related', {'id': r['id'], 'limit': 5})
      ]) {
        if (!current()) return;
        try {
          d[request.$1] = await widget.api.call(request.$2, request.$3);
        } catch (_) {}
        if (!current()) return;
        setState(() => detail = {...d});
      }
      if (current()) setState(() => detailBusy = false);
    } catch (e) {
      if (current()) {
        setState(() => detailBusy = false);
        notify(e.toString());
      }
    }
  }

  void notify(String t) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t)));
    }
  }

  Future<dynamic> action(String method, [Json params = const {}]) async {
    if (actionBusy) return null;
    setState(() {
      actionBusy = true;
      activeAction = method;
    });
    try {
      return await widget.api.call(method, params);
    } catch (e) {
      notify(method.startsWith('quarantine_')
          ? '隐私隔离操作未完成，请检查本机配置后重试。'
          : e.toString());
      return null;
    } finally {
      if (mounted) {
        setState(() {
          actionBusy = false;
          activeAction = '';
        });
      }
    }
  }

  Future<bool> confirm(String title, String text) async =>
      await showDialog<bool>(
          context: context,
          builder: (c) =>
              AlertDialog(title: Text(title), content: Text(text), actions: [
                TextButton(
                    onPressed: () => Navigator.pop(c, false),
                    child: const Text('取消')),
                FilledButton(
                    onPressed: () => Navigator.pop(c, true),
                    child: const Text('确认'))
              ])) ??
      false;
  Future<void> mutate(String method) async {
    final old = detail;
    if (!await confirm(method == 'remove' ? '删除记忆' : '归档记忆',
        method == 'remove' ? '删除选中的本机记忆。该操作可能不可撤销。' : '归档选中条目，不再作为活动记忆。')) {
      return;
    }
    final r = await action(method, {'id': old['id']});
    if (r != null && r != false) {
      setState(() => detail = {});
      notify('操作已完成');
      reload();
    }
  }

  Future<void> verify() async {
    final original = value(detail['text']);
    final recordId = detail['id'];
    String evidence = '', correction = original;
    String grade = 'C', type = 'user';
    bool userConfirmed = false, codeChanged = false, testsPassed = false;
    final ok = await showDialog<bool>(
        context: context,
        builder: (c) => StatefulBuilder(
            builder: (c, s) => AlertDialog(
                    title: const Text('核验与纠正候选记忆'),
                    content: SizedBox(
                        width: 520,
                        child: SingleChildScrollView(
                            child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                              DropdownButtonFormField<String>(
                                  value: grade,
                                  decoration:
                                      const InputDecoration(labelText: '证据等级'),
                                  items: {
                                    'A': 'A · 用户明确确认',
                                    'B': 'B · 代码与测试证实',
                                    'C': 'C · 有依据待验证',
                                    'D': 'D · 低置信候选',
                                    'F': 'F · 已证实失败'
                                  }
                                      .entries
                                      .map((e) => DropdownMenuItem(
                                          value: e.key, child: Text(e.value)))
                                      .toList(),
                                  onChanged: (v) => s(() => grade = v ?? 'C')),
                              if (grade == 'A') ...[
                                DropdownButtonFormField<String>(
                                    value: type,
                                    decoration: const InputDecoration(
                                        labelText: '证据类型'),
                                    items: {
                                      'user': '用户确认',
                                      'tool': '工具结果',
                                      'test': '测试',
                                      'artifact': '交付物'
                                    }
                                        .entries
                                        .map((e) => DropdownMenuItem(
                                            value: e.key, child: Text(e.value)))
                                        .toList(),
                                    onChanged: (v) =>
                                        s(() => type = v ?? 'user')),
                                CheckboxListTile(
                                    value: userConfirmed,
                                    onChanged: (v) =>
                                        s(() => userConfirmed = v ?? false),
                                    title: const Text('我明确确认该记忆有效'))
                              ],
                              if (grade == 'B') ...[
                                CheckboxListTile(
                                    value: codeChanged,
                                    onChanged: (v) =>
                                        s(() => codeChanged = v ?? false),
                                    title: const Text('已验证对应代码发生变更')),
                                CheckboxListTile(
                                    value: testsPassed,
                                    onChanged: (v) =>
                                        s(() => testsPassed = v ?? false),
                                    title: const Text('对应测试已通过'))
                              ],
                              const SizedBox(height: 10),
                              TextFormField(
                                  initialValue: evidence,
                                  onChanged: (v) => evidence = v,
                                  decoration: const InputDecoration(
                                      labelText: '核验依据（提供可查证线索）'),
                                  maxLines: 3),
                              const SizedBox(height: 10),
                              TextFormField(
                                  initialValue: correction,
                                  onChanged: (v) => correction = v,
                                  decoration: const InputDecoration(
                                      labelText: '纠正后的正文（未改变则仅核验）'),
                                  maxLines: 4)
                            ]))),
                    actions: [
                      TextButton(
                          onPressed: () => Navigator.pop(c, false),
                          child: const Text('取消')),
                      FilledButton(
                          onPressed: () {
                            if (evidence.trim().isEmpty ||
                                (grade == 'A' && !userConfirmed) ||
                                (grade == 'B' &&
                                    (!codeChanged || !testsPassed))) {
                              notify('请补充真实依据及必要确认');
                              return;
                            }
                            Navigator.pop(c, true);
                          },
                          child: const Text('提交核验'))
                    ])));
    final ev = evidence.trim(), co = correction.trim();

    if (ok != true) return;
    final r = await action('verify', {
      'id': recordId,
      'grade': grade,
      'evidence': ev,
      if (co.isNotEmpty && co != original.trim()) 'correction': co,
      if (grade == 'A') 'evidence_type': type,
      if (grade == 'A') 'user_confirmed': userConfirmed,
      if (grade == 'B') 'code_changed': codeChanged,
      if (grade == 'B') 'tests_passed': testsPassed
    });
    if (r != null) {
      notify('已提交核验');
      open(obj(r));
      reload();
    }
  }

  Future<void> contextCopy() async {
    final r = await action('context', {
      'query': query.text.trim(),
      'project': project,
      if (filterFile.isNotEmpty) 'file': filterFile,
      if (filterCommit.isNotEmpty) 'commit': filterCommit,
      if (settings.containsKey('max_tokens'))
        'max_tokens': settings['max_tokens']
    });
    if (!mounted || r == null) return;
    final d = obj(r);
    await showDialog<void>(
        context: context,
        builder: (c) => AlertDialog(
                title: const Text('上下文预览'),
                content: SizedBox(
                    width: 640,
                    height: 400,
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                              '预计 ${d['estimated_tokens'] ?? '?'} / ${d['max_tokens'] ?? 1200} tokens'),
                          const SizedBox(height: 12),
                          Expanded(
                              child: SingleChildScrollView(
                                  child: SelectableText(value(d['text']))))
                        ])),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c),
                      child: const Text('关闭')),
                  FilledButton.icon(
                      onPressed: () async {
                        await Clipboard.setData(
                            ClipboardData(text: value(d['text'])));
                        if (c.mounted) Navigator.pop(c);
                        notify('已复制上下文');
                      },
                      icon: const Icon(Icons.copy),
                      label: const Text('复制'))
                ]));
  }

  String syncSummary(Json report) {
    final modes = obj(report['source_modes']);
    final names = <String, String>{
      'codex': 'Codex',
      'claude': 'Claude',
      'workbuddy': 'WorkBuddy',
      'qoder': 'Qoder'
    };
    String label(String key) => names[key] ?? key;
    final active = modes.entries
        .where((e) => e.value == 'full' || e.value == 'incremental')
        .map((e) => '${label(e.key)}（${e.value == 'full' ? '全量' : '增量'}）')
        .join('、');
    final missing = modes.entries
        .where((e) => e.value == 'unavailable')
        .map((e) => label(e.key))
        .join('、');
    final errors = modes.entries
        .where((e) => e.value == 'error')
        .map((e) => label(e.key))
        .join('、');
    final held = report['held_legacy_unresolved_rows'];
    final mirrors = report['held_legacy_mirror_rows'];
    final identities = report['held_redacted_identity_rows'];
    final parts = <String>[
      active.isEmpty ? '暂无可同步来源' : '已同步：$active，新增 ${report['inserted'] ?? 0} 条'
    ];
    if (missing.isNotEmpty) parts.add('未找到本机来源：$missing，不影响其他来源');
    if (errors.isNotEmpty) parts.add('读取不完整：$errors，下次重试');
    if (held is num && held > 0) {
      parts.add('有 $held 条旧资料尚不能核实与旧标识或删除记录的关系，未重复导入。需要的内容可人工重新录入。');
      if (mirrors is num && mirrors > 0) {
        parts.add('其中 $mirrors 条 Claude 历史镜像需原始资料核实；其他已核实资料正常同步');
      }
      if (identities is num && identities > 0) {
        parts.add('其中 $identities 条是已脱敏的历史来源，保留原审核，不推测新的证据位置');
      }
    }
    return parts.join('。');
  }

  Future<void> sync() async {
    if (!await confirm('同步本机记忆', '仅读取本机已允许的记录并更新索引，不上传、不联网。')) return;
    final d = await action('sync');
    if (d != null) {
      notify(syncSummary(obj(d)));
      reload();
    }
  }

  ColorScheme get cs => Theme.of(context).colorScheme;
  Widget box(Widget child, {EdgeInsets padding = const EdgeInsets.all(18)}) =>
      Container(
          padding: padding,
          decoration: BoxDecoration(
              color: cs.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: cs.outlineVariant.withOpacity(.65))),
          child: child);
  Widget nav(String p, IconData i, String title) => Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: ListTile(
          leading: Icon(i, size: 20),
          title: Text(title),
          dense: true,
          selected: page == p,
          selectedTileColor: cs.primaryContainer,
          selectedColor: cs.onPrimaryContainer,
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          onTap: () => navigate(p, nextKind: '', nextProject: '')));
  @override
  Widget build(BuildContext context) => Shortcuts(
          shortcuts: const {
            SingleActivator(LogicalKeyboardKey.keyK, control: true):
                _SearchIntent(),
            SingleActivator(LogicalKeyboardKey.keyR, control: true):
                _ReloadIntent(),
            SingleActivator(LogicalKeyboardKey.escape): _CloseIntent()
          },
          child: Actions(
              actions: {
                _SearchIntent: CallbackAction<_SearchIntent>(onInvoke: (_) {
                  searchFocus.requestFocus();
                  return null;
                }),
                _ReloadIntent: CallbackAction<_ReloadIntent>(onInvoke: (_) {
                  reload();
                  return null;
                }),
                _CloseIntent: CallbackAction<_CloseIntent>(onInvoke: (_) {
                  setState(() {
                    detail = {};
                    detailRevision++;
                  });
                  return null;
                })
              },
              child: Focus(
                  autofocus: true,
                  child: Scaffold(
                      body: Row(children: [
                    Container(
                        width: 208,
                        color: cs.surface,
                        child: SafeArea(
                            child: Column(children: [
                          Padding(
                              padding:
                                  const EdgeInsets.fromLTRB(18, 24, 12, 21),
                              child: Row(children: [
                                Container(
                                    width: 40,
                                    height: 40,
                                    decoration: BoxDecoration(
                                        color: cs.primary,
                                        borderRadius:
                                            BorderRadius.circular(12)),
                                    child: Icon(Icons.memory_rounded,
                                        color: cs.onPrimary)),
                                const SizedBox(width: 10),
                                const Expanded(
                                    child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                      FittedBox(
                                          fit: BoxFit.scaleDown,
                                          alignment: Alignment.centerLeft,
                                          child: Text('DevMemory',
                                              style: TextStyle(
                                                  fontSize: 17,
                                                  fontWeight:
                                                      FontWeight.w800))),
                                      Text('本机开发记忆库',
                                          style: TextStyle(fontSize: 11))
                                    ]))
                              ])),
                          Expanded(
                              child: ListView(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 10),
                                  children: [
                                nav('home', Icons.dashboard_outlined, '总览'),
                                nav('browse', Icons.search, '记忆浏览'),
                                nav('failure', Icons.warning_amber_outlined,
                                    '失败与风险'),
                                nav('insights', Icons.insights_outlined, '洞察'),
                                nav('settings', Icons.settings_outlined, '设置'),
                                const Divider(height: 30),
                                Padding(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 12),
                                    child: Text('八类记忆',
                                        style: TextStyle(
                                            fontSize: 12,
                                            color: cs.onSurfaceVariant))),
                                ...kinds.entries.map((e) => ListTile(
                                    dense: true,
                                    leading: Icon(kindIcons[e.key], size: 17),
                                    title: Text(e.value),
                                    selected: page == 'browse' && kind == e.key,
                                    onTap: () => navigate('browse',
                                        nextKind: e.key, nextProject: ''),
                                    trailing: Text(value(
                                        obj(stats['by_kind'])[e.key] ?? 0))))
                              ])),
                          const Padding(
                              padding: EdgeInsets.all(16),
                              child: Row(children: [
                                Icon(Icons.lock_outline, size: 15),
                                SizedBox(width: 7),
                                Text('本地优先 · 离线索引',
                                    style: TextStyle(fontSize: 11))
                              ]))
                        ]))),
                    Expanded(
                        child: Column(children: [
                      Padding(
                          padding: const EdgeInsets.fromLTRB(22, 18, 22, 12),
                          child: Row(children: [
                            Expanded(
                                child: TextField(
                                    controller: query,
                                    focusNode: searchFocus,
                                    onChanged: search,
                                    onSubmitted: (_) => navigate(
                                        page == 'failure'
                                            ? 'failure'
                                            : 'browse'),
                                    decoration: const InputDecoration(
                                        prefixIcon: Icon(Icons.search),
                                        hintText: '搜索项目、缺陷、决策或证据…',
                                        suffixText: 'Ctrl + K'))),
                            const SizedBox(width: 12),
                            OutlinedButton.icon(
                                onPressed: actionBusy ? null : sync,
                                icon: const Icon(Icons.sync),
                                label: const Text('同步')),
                            const SizedBox(width: 8),
                            FilledButton.icon(
                                onPressed: actionBusy ? null : contextCopy,
                                icon: const Icon(Icons.copy_outlined),
                                label: const Text('复制上下文'))
                          ])),
                      if (busy || actionBusy)
                        const LinearProgressIndicator(minHeight: 2),
                      if (activeAction == 'sync')
                        const Padding(
                            padding: EdgeInsets.symmetric(
                                horizontal: 20, vertical: 4),
                            child: Text('正在同步并核对本机记录 · 完成后自动刷新',
                                style: TextStyle(fontSize: 12))),
                      Expanded(
                          child: error.isNotEmpty
                              ? Center(
                                  child: Padding(
                                      padding: const EdgeInsets.all(25),
                                      child: Column(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(Icons.error_outline,
                                                size: 48, color: cs.error),
                                            const SizedBox(height: 14),
                                            const Text('暂时无法加载本机记忆'),
                                            SelectableText(error),
                                            const SizedBox(height: 12),
                                            FilledButton(
                                                onPressed: reload,
                                                child: const Text('重试'))
                                          ])))
                              : Row(children: [
                                  Expanded(
                                      child: page == 'home'
                                          ? home()
                                          : page == 'settings'
                                              ? settingsPage()
                                              : page == 'insights'
                                                  ? insightsPage()
                                                  : browse()),
                                  if (detail.isNotEmpty)
                                    SizedBox(width: 360, child: detailPanel())
                                ]))
                    ]))
                  ])))));
  Widget headline(String title, String sub) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title,
            style: const TextStyle(
                fontSize: 28, fontWeight: FontWeight.w800, letterSpacing: -.5)),
        const SizedBox(height: 6),
        Text(sub, style: TextStyle(color: cs.onSurfaceVariant))
      ]);
  Widget home() =>
      ListView(padding: const EdgeInsets.fromLTRB(22, 12, 22, 24), children: [
        headline('开发工作台', '让历史经验成为下一次开发的本机上下文。'),
        const SizedBox(height: 20),
        if (obj(stats['last_sync'])['held_legacy_unresolved_rows'] is num &&
            (obj(stats['last_sync'])['held_legacy_unresolved_rows'] as num) > 0)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: SelectableText(syncSummary(obj(stats['last_sync']))),
          ),
        Wrap(spacing: 12, runSpacing: 12, children: [
          metric('全部记忆', stats['total'] ?? 0, Icons.memory),
          metric('项目数量', records(stats['projects']).length, Icons.folder_open),
          metric(
              '缺陷与失败',
              (obj(stats['by_kind'])['bug'] ?? 0) +
                  (obj(stats['by_kind'])['failure'] ?? 0),
              Icons.warning_amber),
          metric('证据等级', obj(stats['by_grade']).length, Icons.verified_outlined)
        ]),
        const SizedBox(height: 22),
        const Text('八类记忆',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
        const SizedBox(height: 10),
        Wrap(
            spacing: 12,
            runSpacing: 12,
            children: kinds.entries
                .map((e) => InkWell(
                    onTap: () =>
                        navigate('browse', nextKind: e.key, nextProject: ''),
                    borderRadius: BorderRadius.circular(14),
                    child: SizedBox(
                        width: 147,
                        child: box(Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Icon(kindIcons[e.key], color: cs.primary),
                              const SizedBox(height: 12),
                              Text(e.value,
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w600)),
                              Text(value(obj(stats['by_kind'])[e.key] ?? 0),
                                  style: TextStyle(color: cs.onSurfaceVariant))
                            ])))))
                .toList()),
        const SizedBox(height: 22),
        const Text('项目',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
        const SizedBox(height: 10),
        box(records(stats['projects']).isEmpty
            ? empty('还没有项目', '同步允许的本机记录后，项目将自动显示。')
            : Column(
                children: records(stats['projects'])
                    .map((e) => ListTile(
                        leading: const Icon(Icons.folder_outlined),
                        title: Tooltip(
                            message: projectTooltip(e),
                            child: Text(projectLabel(e))),
                        trailing: Text('${e['count']} 条'),
                        onTap: () => navigate('browse',
                            nextProject: value(e['name']), nextKind: '')))
                    .toList()))
      ]);
  String projectLabel(Json entry) {
    final key = value(entry['name']);
    final friendly = value(entry['display_name']);
    if (friendly.isEmpty || friendly == key) return key;
    return '$friendly · $key';
  }

  Json projectIdentity(String key) => records(stats['projects'])
      .firstWhere((e) => value(e['name']) == key, orElse: () => {'name': key});
  String projectTooltip(Json entry) {
    final path =
        value(entry['path'] ?? entry['project_path'] ?? entry['scope_path']);
    return path.isEmpty ? projectLabel(entry) : '${projectLabel(entry)}\n$path';
  }

  String statusLabel(dynamic status) =>
      {
        'candidate': '待核验候选',
        'proposed': '待核验候选',
        'active': '有效',
        'archived': '已归档',
        'failed': '失败',
        'invalidated': '已失效'
      }[value(status)] ??
      value(status);
  String gradeLabel(Json row) {
    final grade = value(row['grade']);
    final candidate = ['candidate', 'proposed'].contains(value(row['status']));
    if (candidate) return grade.isEmpty ? '待核验候选' : '候选 · $grade';
    return grade.isEmpty ? '未核验' : grade;
  }

  Future<void> chooseProjectPath() async {
    String path = project;
    final chosen = await showDialog<String>(
        context: context,
        builder: (c) => AlertDialog(
                title: const Text('按完整项目路径查找'),
                content: SizedBox(
                    width: 500,
                    child: TextFormField(
                        initialValue: path,
                        onChanged: (v) => path = v,
                        decoration: const InputDecoration(
                            labelText: '完整路径或项目唯一 ID',
                            hintText: r'D:\work\client'),
                        onFieldSubmitted: (v) => Navigator.pop(c, v.trim()))),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c),
                      child: const Text('取消')),
                  FilledButton(
                      onPressed: () => Navigator.pop(c, path.trim()),
                      child: const Text('应用'))
                ]));
    if (chosen != null) navigate(page, nextProject: chosen);
  }

  String feedbackText(dynamic v) {
    if (v == null) return '未测';
    if (v is Map) {
      return v.entries
          .map((e) => '${e.key}：${feedbackText(e.value)}')
          .join('\n');
    }
    if (v is List) return v.map(feedbackText).join('\n');
    return value(v);
  }

  Widget metric(String label, dynamic number, IconData i) => SizedBox(
      width: 170,
      child:
          box(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(i, color: cs.primary),
        const SizedBox(height: 10),
        Text('$number',
            style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
        Text(label, style: TextStyle(color: cs.onSurfaceVariant))
      ])));
  Widget empty(String h, String t) => Padding(
      padding: const EdgeInsets.all(26),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Icon(Icons.inbox_outlined, size: 42, color: cs.outline),
        const SizedBox(height: 10),
        Text(h, style: const TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 6),
        Text(t,
            textAlign: TextAlign.center,
            style: TextStyle(color: cs.onSurfaceVariant))
      ]));
  Widget browse() => Padding(
      padding: const EdgeInsets.fromLTRB(22, 12, 22, 18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        headline(page == 'failure' ? '失败与风险' : '记忆浏览',
            page == 'failure' ? '检索过去的失败，避免重复踩坑。' : '按项目、类型或全文筛选；点击一条查看证据。'),
        const SizedBox(height: 14),
        Wrap(spacing: 10, runSpacing: 8, children: [
          SizedBox(
              width: 270,
              child: DropdownButton<String>(
                  isExpanded: true,
                  value: project,
                  items: [
                    const DropdownMenuItem(value: '', child: Text('全部项目')),
                    ...records(stats['projects'])
                        .where((e) => value(e['name']).isNotEmpty)
                        .map((e) => DropdownMenuItem(
                            value: value(e['name']),
                            child: Tooltip(
                                message: projectTooltip(e),
                                child: Text(projectLabel(e),
                                    overflow: TextOverflow.ellipsis)))),
                    if (project.isNotEmpty &&
                        !records(stats['projects'])
                            .any((e) => value(e['name']) == project))
                      DropdownMenuItem(
                          value: project,
                          child: Tooltip(
                              message: project,
                              child: Text(project,
                                  overflow: TextOverflow.ellipsis)))
                  ],
                  onChanged: (v) => navigate(page, nextProject: v ?? ''))),
          if (filterFile.isNotEmpty)
            InputChip(
                label: Text('文件: $filterFile', overflow: TextOverflow.ellipsis),
                onDeleted: () {
                  setState(() => filterFile = '');
                  reload();
                }),
          if (filterCommit.isNotEmpty)
            InputChip(
                label: Text('提交: ${filterCommit.substring(0, 12)}'),
                onDeleted: () {
                  setState(() => filterCommit = '');
                  reload();
                }),
          TextButton.icon(
              onPressed: chooseProjectPath,
              icon: const Icon(Icons.folder_open_outlined),
              label: const Text('完整路径')),
          if (page != 'failure')
            DropdownButton<String>(
                value: kind,
                items: [
                  const DropdownMenuItem(value: '', child: Text('全部类型')),
                  ...kinds.entries.map((e) =>
                      DropdownMenuItem(value: e.key, child: Text(e.value)))
                ],
                onChanged: (v) => navigate(page, nextKind: v ?? '')),
          TextButton.icon(
              onPressed: () {
                query.clear();
                filterFile = '';
                filterCommit = '';
                navigate(page, nextKind: '', nextProject: '');
              },
              icon: const Icon(Icons.clear),
              label: const Text('清除条件'))
        ]),
        const SizedBox(height: 8),
        Text('${results.length} 条结果 · 最多显示 100 条',
            style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12)),
        Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
                onPressed: actionBusy || busy ? null : reportMissed,
                icon: const Icon(Icons.report_gmailerrorred_outlined, size: 18),
                label: const Text('相关记忆未被找到（漏召回）'))),
        const SizedBox(height: 8),
        Expanded(
            child: results.isEmpty
                ? Center(
                    child: empty(busy ? '正在加载' : '没有匹配记忆', '调整关键词或尝试同步本机记录。'))
                : ListView.separated(
                    itemCount: results.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (_, i) {
                      final r = results[i];
                      return InkWell(
                          onTap: () => open(r),
                          borderRadius: BorderRadius.circular(14),
                          child: box(Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(children: [
                                  Icon(kindIcons[r['kind']] ?? Icons.notes,
                                      color: cs.primary, size: 20),
                                  const SizedBox(width: 8),
                                  Expanded(
                                      child: Text(
                                          value(r['title']).isEmpty
                                              ? value(r['text'])
                                              : value(r['title']),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                              fontWeight: FontWeight.w700,
                                              fontSize: 15))),
                                  badge(gradeLabel(r))
                                ]),
                                const SizedBox(height: 7),
                                Text(value(r['text']),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style:
                                        TextStyle(color: cs.onSurfaceVariant)),
                                const SizedBox(height: 7),
                                Text(
                                    [
                                      projectLabel(
                                          projectIdentity(value(r['project']))),
                                      kinds[r['kind']] ?? value(r['kind']),
                                      statusLabel(r['status']),
                                      value(r['ts'])
                                    ].where((x) => x.isNotEmpty).join('  ·  '),
                                    style: TextStyle(
                                        fontSize: 11,
                                        color: cs.onSurfaceVariant))
                              ])));
                    }))
      ]));
  Widget badge(String s) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
          color: cs.secondaryContainer, borderRadius: BorderRadius.circular(8)),
      child: Text(s,
          style: TextStyle(fontSize: 11, color: cs.onSecondaryContainer)));
  Future<void> linkGitEvidence() async {
    final recordId = detail['id'];
    final recordRevision = detailRevision;
    if (recordId == null) return;
    String path = '', commit = '', fileInput = '';
    final requested = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
                title: const Text('核对本地 Git 提交'),
                content: SizedBox(
                    width: 520,
                    child: SingleChildScrollView(
                        child: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                          const Text(
                              '只核对当前记忆所属的同一仓库。先进行只读预览，不修改 Git 仓库、代码或记忆评级。'),
                          const SizedBox(height: 12),
                          TextFormField(
                              onChanged: (v) => path = v,
                              decoration: const InputDecoration(
                                  labelText: '完整本地仓库路径（必填）',
                                  hintText: r'D:\work\project')),
                          const SizedBox(height: 12),
                          TextFormField(
                              onChanged: (v) => commit = v,
                              decoration: const InputDecoration(
                                  labelText: '明确提交 SHA（必填）')),
                          const SizedBox(height: 12),
                          TextFormField(
                              onChanged: (v) => fileInput = v,
                              maxLines: 3,
                              decoration: const InputDecoration(
                                  labelText: '仓库相对文件路径（可选，每行一个）')),
                          const SizedBox(height: 8),
                          const Text('提交证据仅说明文件发生变更；不能证明问题已解决、测试已通过或已发布。')
                        ]))),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c, false),
                      child: const Text('取消')),
                  FilledButton(
                      onPressed: () => Navigator.pop(c, true),
                      child: const Text('只读预览'))
                ]));
    if (!mounted || requested != true || recordRevision != detailRevision) {
      return;
    }
    path = path.trim();
    commit = commit.trim();
    final files = fileInput
        .split('\n')
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .toSet()
        .toList(growable: false);
    if (path.isEmpty || !RegExp(r'^[0-9a-fA-F]{7,64}$').hasMatch(commit)) {
      notify('请输入完整仓库路径及明确提交 SHA（7 至 64 位十六进制）');
      return;
    }
    final p = await action('git_preview',
        {'id': recordId, 'path': path, 'commit': commit, 'files': files});
    if (!mounted || recordRevision != detailRevision) return;
    final preview = obj(p);
    final resolved = value(preview['commit']);
    final kind = value(preview['evidence_kind']);
    if (preview['state'] != 'verified' ||
        preview['causal_claim'] != false ||
        preview['reference_kind'] != 'explicit' ||
        !RegExp(r'^(?:[0-9a-f]{40}|[0-9a-f]{64})$', caseSensitive: false)
            .hasMatch(resolved) ||
        !['git_change', 'commit_reference_only'].contains(kind)) {
      if (p != null) notify('未获得有效的同仓提交证据，未建立关联');
      return;
    }
    final accepted = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
                title: const Text('提交核对结果'),
                content: SizedBox(
                    width: 520,
                    child: SingleChildScrollView(
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                          Text(
                              kind == 'git_change'
                                  ? '已核对指定文件发生变更'
                                  : '仅核对提交引用，未证明指定文件变更',
                              style:
                                  const TextStyle(fontWeight: FontWeight.w700)),
                          const SizedBox(height: 10),
                          const Text('不可变完整 SHA'),
                          SelectableText(resolved),
                          const SizedBox(height: 10),
                          Text(
                              '文件：${files.isEmpty ? '未指定' : files.join('\n')}'),
                          const SizedBox(height: 10),
                          const Text('只关联当前记忆与该提交证据。不会修改仓库、代码、核验等级或标记问题已解决。')
                        ]))),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c, false),
                      child: const Text('取消')),
                  FilledButton(
                      onPressed: () => Navigator.pop(c, true),
                      child: const Text('确认建立关联'))
                ]));
    if (!mounted || accepted != true || recordRevision != detailRevision) {
      return;
    }
    final linked = await action('git_link', {
      'id': recordId,
      'path': path,
      'commit': resolved,
      'files': files,
      'confirmed': true
    });
    if (!mounted || recordRevision != detailRevision || linked == null) return;
    if (linked is Map &&
        linked['state'] == 'verified' &&
        linked['saved'] == true &&
        linked['causal_claim'] == false &&
        linked['commit'] == resolved) {
      notify('已关联提交证据（不代表问题已解决）');
      open(detail);
    } else {
      notify('关联未确认成功，请重新核对');
    }
  }

  bool validLocator() => obj(detail['locator'])['found'] == true;
  String locatorText() {
    final l = obj(detail['locator']);
    if (l['found'] != true) return '证据不可用';
    final lines = [
      if (l['matched_mirror'] == true) '已核对的历史镜像（并非原始时间和位置）',
      if (l['matched_mirror'] == true && l['actual_ts'] is num)
        '镜像时间：${DateTime.fromMillisecondsSinceEpoch(((l['actual_ts'] as num) * 1000).round()).toLocal()}',
      ...['source', 'link', 'file', 'table', 'turn', 'line', 'item', 'message']
          .where((k) => l[k] != null)
          .map((k) => '$k: ${value(l[k])}')
    ];
    return lines.join('\n');
  }

  void reverseGit(Json commit, {bool fileOnly = false}) {
    final scope = value(detail['project']);
    final sha = value(commit['sha']);
    final file = value(commit['file']);
    if (scope.isEmpty ||
        commit['causal_claim'] != false ||
        !['git_change', 'commit_reference_only']
            .contains(commit['evidence_kind']) ||
        !RegExp(r'^(?:[a-f0-9]{40}|[a-f0-9]{64})$', caseSensitive: false)
            .hasMatch(sha)) return;
    debounce?.cancel();
    query.clear();
    setState(() {
      project = scope;
      kind = '';
      page = 'browse';
      filterFile = fileOnly ? file : '';
      filterCommit = fileOnly ? '' : sha;
      detail = {};
      detailRevision++;
    });
    reload();
  }

  Widget gitReverseList() {
    final links = records(detail['commits']);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const Text('本地提交证据 · 反查（关联不代表因果）',
          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
      if (links.isEmpty) const Text('暂无已核对的提交关联'),
      ...links.map((c) {
        final sha = value(c['sha']);
        final file = value(c['file']);
        final available = value(detail['project']).isNotEmpty &&
            c['causal_claim'] == false &&
            ['git_change', 'commit_reference_only']
                .contains(c['evidence_kind']) &&
            RegExp(r'^(?:[a-f0-9]{40}|[a-f0-9]{64})$', caseSensitive: false)
                .hasMatch(sha);
        if (!available) return const Text('提交证据不可用');
        if (c['historical_scope'] == true) {
          return Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SelectableText(sha, style: const TextStyle(fontSize: 11)),
                    if (file.isNotEmpty) Text(file),
                    const Text('旧范围的核验关联 · 当前范围需要重新核验')
                  ]));
        }
        return Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SelectableText(sha, style: const TextStyle(fontSize: 11)),
              if (file.isNotEmpty) Text(file),
              Wrap(spacing: 4, children: [
                TextButton(
                    onPressed: () => reverseGit(c), child: const Text('按提交反查')),
                if (file.isNotEmpty && c['evidence_kind'] == 'git_change')
                  TextButton(
                      onPressed: () => reverseGit(c, fileOnly: true),
                      child: const Text('按文件反查'))
              ])
            ]));
      })
    ]);
  }

  Widget detailPanel() => Container(
      decoration: BoxDecoration(
          color: cs.surface,
          border: Border(left: BorderSide(color: cs.outlineVariant))),
      child: Column(children: [
        ListTile(
            title: const Text('证据详情',
                style: TextStyle(fontWeight: FontWeight.w700)),
            trailing: IconButton(
                tooltip: '关闭',
                onPressed: () {
                  setState(() {
                    detail = {};
                    detailRevision++;
                  });
                },
                icon: const Icon(Icons.close))),
        if (detailBusy) const LinearProgressIndicator(),
        Expanded(
            child: ListView(padding: const EdgeInsets.all(17), children: [
          Text(value(detail['title']),
              style:
                  const TextStyle(fontSize: 19, fontWeight: FontWeight.w700)),
          const SizedBox(height: 10),
          Wrap(spacing: 6, runSpacing: 6, children: [
            badge(gradeLabel(detail)),
            badge(kinds[detail['kind']] ?? value(detail['kind'])),
            badge(statusLabel(detail['status']))
          ]),
          const SizedBox(height: 16),
          SelectableText(value(detail['text'])),
          const Divider(height: 28),
          OutlinedButton.icon(
              onPressed: actionBusy || detailBusy ? null : linkGitEvidence,
              icon: const Icon(Icons.fact_check_outlined),
              label: const Text('核对本地 Git 提交')),
          gitReverseList(),
          const SizedBox(height: 12),
          ...[
            'project',
            'source',
            'session',
            'ts',
            'evidence',
            'history',
            'locator',
            'lifecycle',
            'related'
          ].map((k) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                        {
                          'project': '项目',
                          'source': '来源',
                          'session': '会话',
                          'ts': '时间',
                          'ref': '引用',
                          'evidence': '核验证据',
                          'history': '变更记录',
                          'locator': '可核验证据定位',
                          'lifecycle': '生命周期',
                          'related': '相关记忆',
                          'commits': '本地提交证据（仅改动/引用，不证明已解决）'
                        }[k]!,
                        style: const TextStyle(
                            fontWeight: FontWeight.w700, fontSize: 12)),
                    const SizedBox(height: 4),
                    SelectableText(
                        k == 'locator'
                            ? locatorText()
                            : pretty(detail[k]).isEmpty
                                ? '—'
                                : pretty(detail[k]),
                        style:
                            TextStyle(color: cs.onSurfaceVariant, fontSize: 12))
                  ]))),
        ])),
        Padding(
            padding: const EdgeInsets.all(12),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              FilledButton(
                  onPressed: actionBusy ? null : verify,
                  child: const Text('核验 / 纠正')),
              OutlinedButton.icon(
                  onPressed: validLocator()
                      ? () =>
                          Clipboard.setData(ClipboardData(text: locatorText()))
                              .then((_) => notify('证据引用已复制'))
                      : null,
                  icon: const Icon(Icons.copy_outlined, size: 16),
                  label: const Text('复制证据')),
              OutlinedButton(
                  onPressed: actionBusy ? null : () => mutate('archive'),
                  child: const Text('归档')),
              TextButton(
                  onPressed: actionBusy ? null : () => mutate('remove'),
                  style: TextButton.styleFrom(foregroundColor: cs.error),
                  child: const Text('删除')),
              OutlinedButton(
                  onPressed: actionBusy ? null : () => feedback('hit'),
                  child: const Text('有帮助')),
              OutlinedButton(
                  onPressed: actionBusy ? null : () => feedback('wrong'),
                  child: const Text('不准确')),
              OutlinedButton(
                  onPressed:
                      actionBusy ? null : () => feedback('false_positive'),
                  child: const Text('不相关（误召回）'))
            ]))
      ]));
  Future<void> openInsightPage(String section, String title,
      {String? parent, String? field}) async {
    final scope = project;
    await showDialog<void>(
        context: context,
        builder: (_) => InsightPager(
            api: widget.api,
            project: scope,
            section: section,
            title: title,
            parent: parent,
            field: field,
            expectedRevision: insights['revision'] is String
                ? insights['revision'] as String
                : null));
  }

  Widget insightsPage() {
    final sections = obj(insights['sections']);
    return ListView(padding: const EdgeInsets.all(22), children: [
      headline('洞察', '精确统计所有本机证据，分页阅读每条结果与完整关联。'),
      const SizedBox(height: 18),
      ...{
        'repeated_bugs': '重复缺陷',
        'risks': '风险',
        'coverage': '覆盖范围',
        'environments': '环境差异',
        'regressions': '回归风险',
        'repeated_work': '重复工作',
        'skill_candidates': '技能候选',
        'feedback': '反馈（仅已标注样本；未测不等于零）',
        'lifecycle': '生命周期 · 冲突 / 过期 / 演进'
      }.entries.map((e) {
        final section = obj(sections[e.key]);
        final paged = section.containsKey('total');
        final summary = obj(section['summary']);
        final items =
            section['items'] is List ? section['items'] as List : const [];
        return Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: box(
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(
                    child: Text(e.value,
                        style: const TextStyle(
                            fontSize: 17, fontWeight: FontWeight.w700))),
                if (paged)
                  TextButton.icon(
                      icon: const Icon(Icons.list_alt_outlined),
                      onPressed: () => openInsightPage(e.key, e.value),
                      label: Text('查看全部（${section['total']}）'))
              ]),
              const SizedBox(height: 8),
              if (paged) ...[
                if (summary.isNotEmpty)
                  SelectableText(e.key == 'feedback'
                      ? feedbackText(summary)
                      : pretty(summary)),
                if (items.isEmpty) const Text('暂无证据'),
                for (final item in items)
                  InsightEntry(
                      value: item,
                      onDetail: (parent, field) => openInsightPage(
                          e.key, '${e.value} · ${insightFieldName(field)}',
                          parent: parent, field: field))
              ] else
                SelectableText(e.key == 'feedback'
                    ? feedbackText(insights[e.key])
                    : pretty(insights[e.key]).isEmpty
                        ? '暂无证据'
                        : pretty(insights[e.key]))
            ])));
      })
    ]);
  }

  Future<void> editSettings() async {
    String projects = (settings['exclude_projects'] as List? ?? []).join('\n'),
        sessions = (settings['exclude_sessions'] as List? ?? []).join('\n'),
        tokens = value(settings['max_tokens'] ?? 1200);
    final ok = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
                title: const Text('编辑隐私配置'),
                content: SizedBox(
                    width: 500,
                    child: SingleChildScrollView(
                        child: Column(children: [
                      const Text('每行一项。新增排除条件将清除相关已有索引。'),
                      const SizedBox(height: 12),
                      TextFormField(
                          initialValue: projects,
                          onChanged: (v) => projects = v,
                          maxLines: 3,
                          decoration: const InputDecoration(labelText: '排除项目')),
                      const SizedBox(height: 12),
                      TextFormField(
                          initialValue: sessions,
                          onChanged: (v) => sessions = v,
                          maxLines: 3,
                          decoration: const InputDecoration(labelText: '排除会话')),
                      const SizedBox(height: 12),
                      TextFormField(
                          initialValue: tokens,
                          onChanged: (v) => tokens = v,
                          keyboardType: TextInputType.number,
                          decoration:
                              const InputDecoration(labelText: '上下文 token 上限'))
                    ]))),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c, false),
                      child: const Text('取消')),
                  FilledButton(
                      onPressed: () => Navigator.pop(c, true),
                      child: const Text('下一步'))
                ]));
    final max = int.tryParse(tokens);
    final p = projects
        .split('\n')
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .toList();
    final s = sessions
        .split('\n')
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .toList();

    if (ok != true) return;
    if (max == null || max < 32 || max > 10000) {
      notify('请输入 32 至 10000 的 token 上限');
      return;
    }
    if (!await confirm('保存隐私配置', '满足新排除条件的存量记忆将从索引清除，请确认。')) return;
    final r = await action('settings', {
      'set': {'exclude_projects': p, 'exclude_sessions': s, 'max_tokens': max}
    });
    if (r != null) {
      notify('配置已保存');
      reload();
    }
  }

  Future<void> reportMissed() async {
    if (!await confirm('标记漏召回', '确认本次检索遗漏了你认为相关的记忆。只记录反馈类型，不保存查询正文。')) return;
    final r = await action('feedback', {
      'verdict': 'false_negative',
      if (project.isNotEmpty) 'project': project
    });
    if (r != null) notify('已记录漏召回反馈');
  }

  Future<void> feedback(String verdict) async {
    final r =
        await action('feedback', {'id': detail['id'], 'verdict': verdict});
    if (r != null) notify('反馈已记录');
  }

  String quarantineEntity(dynamic v) =>
      {
        'record': '记忆',
        'records': '记忆',
        'fact': '事实',
        'facts': '事实',
        'ref': '引用',
        'refs': '引用',
        'snapshot': '快照',
        'snapshots': '快照',
        'history': '历史记录',
        'feedback': '反馈'
      }[value(v)] ??
      '隔离项';
  Future<void> reviewQuarantine() async {
    final raw = await action('quarantine_list');
    if (!mounted || raw == null) return;
    final items =
        records(raw).where((r) => r['id'] is int || r['id'] is String).toList();
    final selected = await showDialog<Json>(
        context: context,
        builder: (c) => AlertDialog(
                title: const Text('旧库隐私隔离'),
                content: SizedBox(
                    width: 540,
                    height: 420,
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                              '隔离项不用于检索和上下文复制。这里只显示安全元数据，不提供原凭证或原会话正文；如有必要请自行在原客户端核对。'),
                          const SizedBox(height: 12),
                          Text(
                              '待审核隔离项：${items.where((q) => q['state'] == 'pending').length} / 共 ${items.length} 项'),
                          const SizedBox(height: 8),
                          Expanded(
                              child: items.isEmpty
                                  ? const Center(child: Text('暂无隔离项'))
                                  : ListView.separated(
                                      itemCount: items.length,
                                      separatorBuilder: (_, __) =>
                                          const Divider(height: 1),
                                      itemBuilder: (_, i) {
                                        final q = items[i];
                                        final restorable =
                                            q['state'] == 'pending' &&
                                                ['record', 'snapshot']
                                                    .contains(q['entity']);
                                        final n = q['redacted_count'] is num
                                            ? q['redacted_count']
                                            : '—';
                                        return ListTile(
                                            leading: const Icon(
                                                Icons.shield_outlined),
                                            title: Text(
                                                '${quarantineEntity(q['entity'])} · 已安全处理 $n 处'),
                                            subtitle: Text(restorable
                                                ? '打开脱敏安全预览'
                                                : q['state'] == 'restored'
                                                    ? '已恢复安全投影'
                                                    : '仅保留隔离元数据'),
                                            trailing:
                                                const Icon(Icons.chevron_right),
                                            onTap: restorable
                                                ? () => Navigator.pop(c, q)
                                                : null);
                                      }))
                        ])),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c),
                      child: const Text('关闭'))
                ]));
    if (!mounted || selected == null) return;
    final id = selected['id'];
    final rawReview = await action('quarantine_review', {'id': id});
    if (!mounted || rawReview == null) return;
    final safe = obj(rawReview);
    if (safe['state'] != 'pending' ||
        !['record', 'snapshot'].contains(safe['entity'])) {
      notify('该隔离项当前不可恢复。');
      return;
    }
    final isSnapshot = safe['entity'] == 'snapshot';
    // Only the API's explicit safe projection may be rendered. Unknown keys are never displayed.
    final payload = obj(safe['payload']);
    final record = obj(payload['record']);
    final safeText = record['text'] is String ? record['text'] as String : '';
    final oldGrade =
        ['A', 'B', 'C', 'D', 'F', 'Archived'].contains(record['grade'])
            ? value(record['grade'])
            : '不适用';
    String replacement = '';
    final first = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
                title: const Text('隔离项 · 安全预览'),
                content: SizedBox(
                    width: 540,
                    child: SingleChildScrollView(
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                          const Text('旧凭证已隔离，不能查看或复制。此处仅显示安全处理后的投影。'),
                          const SizedBox(height: 10),
                          Text('原等级：$oldGrade（恢复不等于重新核验）'),
                          const SizedBox(height: 10),
                          Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                  border: Border.all(
                                      color: Theme.of(c)
                                          .colorScheme
                                          .outlineVariant),
                                  borderRadius: BorderRadius.circular(8)),
                              child: Text(safeText.isEmpty
                                  ? '未提供可展示的安全正文；可审核元数据或手工输入替换内容。'
                                  : safeText)),
                          const SizedBox(height: 12),
                          if (!isSnapshot)
                            TextFormField(
                                onChanged: (v) => replacement = v,
                                maxLines: 4,
                                decoration: const InputDecoration(
                                    labelText: '可选：重新输入安全的替换内容',
                                    hintText: '只填写技术结论，不填写凭证或私人信息')),
                          const SizedBox(height: 8),
                          const Text(
                              '恢复不等于重新核验。正文或核验依据受影响的会降为候选；未受影响且可核对的原核验可保留。')
                        ]))),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c, false),
                      child: const Text('取消')),
                  FilledButton(
                      onPressed: () => Navigator.pop(c, true),
                      child: const Text('下一步 · 审核恢复'))
                ]));
    if (!mounted || first != true) return;
    replacement = replacement.trim();
    if (!isSnapshot &&
        safeText.trim().toLowerCase() == '[redacted]' &&
        replacement.isEmpty) {
      notify('此记忆正文已完全脱敏，必须重新输入技术替换内容。');
      return;
    }

    if (!await confirm(
        '确认恢复安全内容', '你已人工核对，确认只写入安全投影或重新输入的安全内容。不还原凭证，不凭恢复操作升级评级。')) {
      return;
    }
    if (!mounted) return;
    final restored = await action('quarantine_restore', {
      'id': id,
      'reviewed': true,
      if (replacement.isNotEmpty) 'text': replacement
    });
    if (restored is Map &&
        restored['restored'] == true &&
        restored['safe_projection_only'] == true) {
      final grade =
          ['A', 'B', 'C', 'D', 'F', 'Archived'].contains(restored['grade'])
              ? value(restored['grade'])
              : '不适用';
      notify('已恢复安全内容；实际等级：$grade（不代表重新核验）');
      reload();
    } else if (restored != null) {
      notify('未确认安全恢复成功，请检查隔离状态。');
    }
  }

  Widget settingsPage() =>
      ListView(padding: const EdgeInsets.all(22), children: [
        headline('设置', '数据保存在本机；不监听任何网络端口。'),
        const SizedBox(height: 18),
        box(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('外观',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 17)),
          const SizedBox(height: 12),
          SegmentedButton<ThemeMode>(segments: const [
            ButtonSegment(value: ThemeMode.system, label: Text('跟随系统')),
            ButtonSegment(value: ThemeMode.light, label: Text('亮色')),
            ButtonSegment(value: ThemeMode.dark, label: Text('暗色'))
          ], selected: {
            widget.mode
          }, onSelectionChanged: (v) => widget.onMode(v.first))
        ])),
        const SizedBox(height: 12),
        box(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('隐私与索引配置',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 17)),
          const SizedBox(height: 12),
          SelectableText(pretty(settings).isEmpty ? '暂无配置' : pretty(settings)),
          const SizedBox(height: 10),
          Wrap(spacing: 8, children: [
            OutlinedButton(onPressed: reload, child: const Text('刷新配置')),
            FilledButton(
                onPressed: actionBusy ? null : editSettings,
                child: const Text('编辑隐私配置'))
          ])
        ])),
        const SizedBox(height: 12),
        box(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('旧库隐私隔离',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 17)),
          const SizedBox(height: 8),
          const Text(
              '旧库中的可疑内容会隔离，不参与正常检索。可以查看已脱敏安全预览并人工恢复安全投影，不会还原凭证，不凭恢复操作升级评级。'),
          const SizedBox(height: 10),
          OutlinedButton.icon(
              onPressed: actionBusy ? null : reviewQuarantine,
              icon: const Icon(Icons.shield_outlined),
              label: const Text('审核隔离项'))
        ])),
        const SizedBox(height: 12),
        box(const Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('键盘快捷键',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 17)),
              SizedBox(height: 10),
              Text('Ctrl + K  搜索\nCtrl + R  刷新\nEsc  关闭证据详情')
            ]))
      ]);
}

class _SearchIntent extends Intent {
  const _SearchIntent();
}

class _ReloadIntent extends Intent {
  const _ReloadIntent();
}

class _CloseIntent extends Intent {
  const _CloseIntent();
}
