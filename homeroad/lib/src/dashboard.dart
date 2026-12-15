import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'app_state.dart';
import 'gauge.dart';
import 'models.dart';
import 'schedule.dart';
import 'theme.dart';

String _won(int v) =>
    '${v.toString().replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+$)'), (m) => '${m[1]},')}원';

String _clock(DateTime t) {
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '${t.hour < 12 ? '오전' : '오후'} $h:${t.minute.toString().padLeft(2, '0')}';
}

String _dateLine(DateTime t) =>
    '${t.month}월 ${t.day}일 ${weekdayName(t.weekday)}요일 · ${_clock(t)}';

/// 아이용 대시보드. 넓은 화면(태블릿)과 좁은 화면(폰)에서 배치가 다르다.
class Dashboard extends StatefulWidget {
  const Dashboard({super.key, required this.state});
  final AppState state;
  @override
  State<Dashboard> createState() => _DashboardState();
}

class _DashboardState extends State<Dashboard> {
  DateTime now = DateTime.now();
  Timer? _t;

  @override
  void initState() {
    super.initState();
    // "20분 뒤" 같은 문구가 시간이 지나면 바뀌도록 30초마다 갱신
    _t = Timer.periodic(
      const Duration(seconds: 30),
      (_) => setState(() => now = DateTime.now()),
    );
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.state,
    builder: (context, _) {
      final s = widget.state;
      final brief = ScheduleBrief.of(s.schedule, now);
      return LayoutBuilder(
        builder: (context, c) => c.maxWidth >= 700
            ? _Tablet(s: s, brief: brief, now: now)
            : _Phone(s: s, brief: brief, now: now),
      );
    },
  );
}

// ───────────────────────── 공통 조각 ─────────────────────────

/// 영상통화 시작. 서버에 연결되지 않은 데모에서는 안내만 한다.
void _startCall(BuildContext c, AppState s) {
  final call = s.call;
  if (call == null) {
    _soon(c, '영상통화(서버에 연결하면 사용할 수 있어요)');
    return;
  }
  call.start('video');
}

void _soon(BuildContext c, String what) =>
    ScaffoldMessenger.of(c)
        .showSnackBar(SnackBar(content: Text('$what — 준비 중이에요')));

class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.s,
    required this.now,
    required this.compact,
    required this.chip,
  });
  final AppState s;
  final DateTime now;
  final bool compact;
  final Color chip;
  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _dateLine(now),
              style: body(
                compact ? 12 : 15,
                color: const Color(0xFF7A4FD0),
                bold: true,
              ),
            ),
            Text(
              '${s.childName}의 하루',
              style: heading(compact ? 24 : 36, color: onBg(context)),
            ),
          ],
        ),
      ),
      Container(
        padding: EdgeInsets.fromLTRB(
          12,
          compact ? 6 : 8,
          compact ? 14 : 20,
          compact ? 6 : 8,
        ),
        decoration: BoxDecoration(
          color: chip,
          borderRadius: BorderRadius.circular(99),
          boxShadow: const [
            BoxShadow(color: Color(0x2433284A), offset: Offset(0, 4)),
          ],
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.monetization_on_outlined, size: compact ? 20 : 26),
            const SizedBox(width: 8),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${now.month}월 용돈',
                  style: body(
                    compact ? 10 : 12,
                    bold: true,
                  ).copyWith(height: 1.1),
                ),
                Text(_won(s.monthAllowance), style: heading(compact ? 18 : 24)),
              ],
            ),
          ],
        ),
      ),
      const SizedBox(width: 8),
      Semantics(
        button: true,
        label: '설정',
        child: GestureDetector(
          onTap: () => Navigator.of(context)
              .push(MaterialPageRoute(builder: (_) => SettingsPage(state: s))),
          child: Container(
            width: 48,
            height: 48,
            decoration: const BoxDecoration(
              color: Colors.white,
              shape: BoxShape.circle,
              boxShadow: [
                BoxShadow(color: Color(0x1F33284A), offset: Offset(0, 4)),
              ],
            ),
            child: const Icon(Icons.settings_outlined, size: 26, color: ink),
          ),
        ),
      ),
    ],
  );
}

/// 엄마가 집에 오는 정도. 위치를 아직 못 받았으면 안내 문구.
class _CommuteTexts {
  _CommuteTexts(this.s) : c = s.commute;
  final AppState s;
  final Commute? c;
  bool get ready => c != null;
  double get progress => c?.progress ?? 0;
  String get minutes =>
      c == null ? '--' : (c!.arrived ? '도착!' : '${c!.eta.inMinutes}분');
  String get km =>
      c == null ? '' : '${(c!.remainingMeters / 1000).toStringAsFixed(1)}km';
  String arrival(DateTime now) => c == null ? '' : _clock(now.add(c!.eta));
  String get updated {
    final t = s.locUpdatedAt;
    if (t == null) return s.demo ? '데모 위치' : '';
    final m = DateTime.now().difference(t).inMinutes;
    return m < 1 ? '방금 위치 확인' : '$m분 전 위치 확인';
  }
}

class _Tip extends StatelessWidget {
  const _Tip(this.label, this.value);
  final String label, value;
  @override
  Widget build(BuildContext context) => Expanded(
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: body(12, color: const Color(0xFF4B5A78))),
          Text(value, style: heading(22)),
        ],
      ),
    ),
  );
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble(this.s, {this.size = 15});
  final AppState s;
  final double size;
  @override
  Widget build(BuildContext context) {
    final m = s.message;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.only(
          topLeft: Radius.circular(6),
          topRight: Radius.circular(18),
          bottomLeft: Radius.circular(18),
          bottomRight: Radius.circular(18),
        ),
      ),
      child: Text(
        m == null ? '${s.parentName}가 보낸 메시지가 아직 없어요' : '"${m.body}"',
        style: body(size),
      ),
    );
  }
}

List<Widget> _gap(List<Widget> xs, double h) => [
  for (var i = 0; i < xs.length; i++) ...[
    if (i > 0) SizedBox(height: h),
    xs[i],
  ],
];

Widget _todoRows(
  AppState s, {
  Color bg = const Color(0xB8FFFFFF),
  double size = 15,
}) {
  final todos = s.missions.where((m) => m.isTodo).toList();
  if (todos.isEmpty) return Text('오늘 할 일은 모두 끝!', style: body(size));
  return Column(
    children: _gap([
      for (final m in todos)
        CheckRow(
          done: m.done,
          label: m.title,
          bg: bg,
          size: size,
          onTap: m.done ? null : () => s.toggleMission(m),
        ),
    ], 8),
  );
}

// ───────────────────────── 일정 / 준비물 / 미션 카드 ─────────────────────────

class _Supply {
  _Supply(this.label, this.items);
  final String label;
  final List<String> items;
}

List<_Supply> _supplies(AppState s, ScheduleBrief b) {
  final cur = b.next ?? b.now;
  final today = <String>{...?cur?.bring};
  for (final m in s.missions.where((m) => !m.done)) {
    today.addAll(m.items);
  }
  return [
    if (today.isNotEmpty)
      _Supply(cur == null ? '오늘' : '오늘 ${cur.title}', today.toList()),
    if (b.tomorrow.isNotEmpty && b.tomorrow.first.bring.isNotEmpty)
      _Supply('내일 ${b.tomorrow.first.title}', b.tomorrow.first.bring),
  ];
}

class _ScheduleBody extends StatelessWidget {
  const _ScheduleBody({required this.s, required this.b, required this.tile});
  final AppState s;
  final ScheduleBrief b;
  final Color tile;
  @override
  Widget build(BuildContext context) {
    final upNext = b.next;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (b.today.isEmpty)
          Text('오늘은 일정이 없는 날이야', style: body(15))
        else
          for (final e in b.today) ...[
            if (identical(e, upNext))
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: tile,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Pill(b.soonText, bg: const Color(0xFFFFB8A0), size: 12),
                    const SizedBox(height: 4),
                    Text(
                      '${fmt(e.startMin)} ${e.title} 가야 해!',
                      style: heading(21),
                    ),
                  ],
                ),
              )
            else
              Opacity(
                opacity: b.stateOf(e) == 0 ? .6 : 1,
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 2),
                  child: Row(
                    children: [
                      Icon(
                        b.stateOf(e) == 0
                            ? Icons.check_circle
                            : (b.stateOf(e) == 1
                                  ? Icons.play_circle_fill
                                  : Icons.circle_outlined),
                        size: 20,
                        color: b.stateOf(e) == 1
                            ? const Color(0xFFFF8E72)
                            : accent,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          '${fmt(e.startMin)} ${e.title}${b.stateOf(e) == 0 ? ' (끝)' : (b.stateOf(e) == 1 ? ' (지금)' : '')}',
                          style: body(14),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 8),
          ],
        Text(b.tomorrowLine, style: body(13, color: const Color(0xFF7A5A4A))),
      ],
    );
  }
}

class _SuppliesBody extends StatelessWidget {
  const _SuppliesBody({required this.s, required this.b, required this.grid});
  final AppState s;
  final ScheduleBrief b;
  final bool grid;
  @override
  Widget build(BuildContext context) {
    final groups = _supplies(s, b);
    if (groups.isEmpty) return Text('챙길 준비물이 없어요', style: body(15));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final g in groups) ...[
          Text(
            g.label,
            style: body(13, color: const Color(0xFF2F6B53), bold: true),
          ),
          const SizedBox(height: 6),
          if (grid)
            // IntrinsicHeight 안에서 쓰려고 GridView 대신 2열 행으로 직접 배치
            Column(
              children: _gap([
                for (var i = 0; i < g.items.length; i += 2)
                  SizedBox(
                    height: 64,
                    child: Row(
                      children: [
                        Expanded(
                          child: _SupplyTile(
                            g.items[i],
                            s.packed.contains(g.items[i]),
                            () => s.togglePacked(g.items[i]),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: i + 1 < g.items.length
                              ? _SupplyTile(
                                  g.items[i + 1],
                                  s.packed.contains(g.items[i + 1]),
                                  () => s.togglePacked(g.items[i + 1]),
                                )
                              : const SizedBox(),
                        ),
                      ],
                    ),
                  ),
              ], 8),
            )
          else
            Column(
              children: _gap([
                for (final i in g.items)
                  CheckRow(
                    done: s.packed.contains(i),
                    label: i,
                    onTap: () => s.togglePacked(i),
                  ),
              ], 8),
            ),
          const SizedBox(height: 12),
        ],
      ],
    );
  }
}

class _SupplyTile extends StatelessWidget {
  const _SupplyTile(this.label, this.done, this.onTap);
  final String label;
  final bool done;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
    color: Colors.white,
    borderRadius: BorderRadius.circular(18),
    child: InkWell(
      borderRadius: BorderRadius.circular(18),
      onTap: onTap,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.backpack_outlined, size: 26, color: ink),
              const SizedBox(height: 2),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6),
                child: Text(
                  label,
                  textAlign: TextAlign.center,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: body(13),
                ),
              ),
            ],
          ),
          if (done)
            Positioned(
              right: 8,
              top: 8,
              child: Container(
                width: 20,
                height: 20,
                decoration: const BoxDecoration(
                  color: accent,
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.check, size: 13, color: Colors.white),
              ),
            ),
        ],
      ),
    ),
  );
}

class _MissionBody extends StatelessWidget {
  const _MissionBody({required this.s, this.dashed = false});
  final AppState s;
  final bool dashed;
  @override
  Widget build(BuildContext context) {
    final ms = s.missions.where((m) => !m.isTodo).toList();
    final left = ms.where((m) => !m.done).fold<int>(0, (a, m) => a + m.reward);
    if (ms.isEmpty) return Text('엄마가 보낸 미션이 아직 없어요', style: body(15));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ..._gap([
          for (final m in ms)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: dashed
                    ? Border.all(color: const Color(0xFFC9B8EE), width: 2.5)
                    : null,
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          m.title,
                          style: body(16, bold: true).copyWith(
                            decoration: m.done
                                ? TextDecoration.lineThrough
                                : null,
                          ),
                        ),
                        Text(
                          '+${_won(m.reward)}',
                          style: heading(19, color: accent),
                        ),
                      ],
                    ),
                  ),
                  PButton(
                    m.done ? '지급 완료' : '완료',
                    onPressed: m.done ? null : () => s.toggleMission(m),
                  ),
                ],
              ),
            ),
        ], 10),
        if (left > 0)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Text(
              '오늘 최대 +${_won(left)}',
              style: body(13, color: const Color(0xFF5B35A8), bold: true),
            ),
          ),
      ],
    );
  }
}

Widget _titled(String title, Widget child, {Widget? trailing}) => Column(
  crossAxisAlignment: CrossAxisAlignment.start,
  children: [
    Row(
      children: [
        Expanded(child: Text(title, style: body(17, bold: true))),
        if (trailing != null) trailing,
      ],
    ),
    const SizedBox(height: 10),
    child,
  ],
);

// ───────────────────────── 태블릿 (C안: 반원 게이지) ─────────────────────────

class _Tablet extends StatelessWidget {
  const _Tablet({required this.s, required this.brief, required this.now});
  final AppState s;
  final ScheduleBrief brief;
  final DateTime now;
  @override
  Widget build(BuildContext context) {
    final cm = _CommuteTexts(s);
    return Scaffold(
      backgroundColor: isDark(context)
          ? const Color(0xFF0E0D14)
          : const Color(0xFFFFF1F6),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(32, 24, 32, 32),
          child: Column(
            children: [
              _TopBar(
                s: s,
                now: now,
                compact: false,
                chip: const Color(0xFFC9F0DD),
              ),
              const SizedBox(height: 20),
              IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(
                      flex: 3,
                      child: PCard(
                        color: sky,
                        child: Row(
                          children: [
                            SemiGauge(
                              progress: cm.progress,
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(cm.minutes, style: heading(40)),
                                  if (cm.ready && !cm.c!.arrived)
                                    Text(
                                      '남았어',
                                      style: body(
                                        13,
                                        color: const Color(0xFF4B5A78),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 20),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Text(
                                    '${s.parentName}가 집으로 오는 중',
                                    style: body(17, bold: true),
                                  ),
                                  const SizedBox(height: 8),
                                  if (!cm.ready)
                                    Text(
                                      '${s.parentName}의 위치를 기다리는 중이에요',
                                      style: body(15),
                                    )
                                  else
                                    Row(
                                      children: [
                                        _Tip('집까지', cm.km),
                                        const SizedBox(width: 10),
                                        _Tip('도착 예정', cm.arrival(now)),
                                      ],
                                    ),
                                  const SizedBox(height: 8),
                                  Text(
                                    cm.updated,
                                    style: body(
                                      12,
                                      color: const Color(0xFF4B5A78),
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  Align(
                                    alignment: Alignment.centerLeft,
                                    child: FilledButton.icon(
                                      onPressed: () => _startCall(context, s),
                                      icon: const Icon(
                                        Icons.videocam,
                                        size: 20,
                                      ),
                                      label: Text('${s.parentName}와 영상통화'),
                                      style: FilledButton.styleFrom(
                                        backgroundColor: accent,
                                        minimumSize: const Size(0, 48),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(width: 20),
                    Expanded(
                      flex: 2,
                      child: Transform.rotate(
                        angle: -0.017,
                        child: Container(
                          padding: const EdgeInsets.all(20),
                          decoration: const BoxDecoration(
                            color: sticky,
                            borderRadius: BorderRadius.only(
                              topLeft: Radius.circular(8),
                              topRight: Radius.circular(8),
                              bottomLeft: Radius.circular(8),
                              bottomRight: Radius.circular(28),
                            ),
                            boxShadow: [
                              BoxShadow(
                                color: Color(0x2433284A),
                                offset: Offset(0, 8),
                              ),
                            ],
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      '${s.parentName} 메시지',
                                      style: body(16, bold: true),
                                    ),
                                  ),
                                  if (s.message != null)
                                    Text(
                                      _clock(s.message!.at),
                                      style: body(
                                        12,
                                        color: const Color(0xFF665A80),
                                      ),
                                    ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              Text(
                                s.message == null
                                    ? '아직 메시지가 없어요'
                                    : '"${s.message!.body}"',
                                style: heading(19).copyWith(height: 1.4),
                              ),
                              const SizedBox(height: 10),
                              Text('오늘 할 일', style: body(14, bold: true)),
                              const SizedBox(height: 6),
                              _todoRows(
                                s,
                                bg: const Color(0x99FFFFFF),
                                size: 14,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),
              IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(
                      child: PCard(
                        color: Colors.white,
                        child: _titled(
                          '오늘 일정',
                          _ScheduleBody(s: s, b: brief, tile: peach),
                        ),
                      ),
                    ),
                    const SizedBox(width: 20),
                    Expanded(
                      child: PCard(
                        color: mint,
                        child: _titled(
                          '준비물',
                          _SuppliesBody(s: s, b: brief, grid: true),
                        ),
                      ),
                    ),
                    const SizedBox(width: 20),
                    Expanded(
                      child: PCard(
                        color: lavender,
                        child: _titled(
                          '${s.parentName} 미션',
                          _MissionBody(s: s, dashed: true),
                          trailing: const Text(
                            '완료하면 용돈!',
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFF5B35A8),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ───────────────────────── 폰 (B안: 상단 고정 + 탭) ─────────────────────────

class _Phone extends StatefulWidget {
  const _Phone({required this.s, required this.brief, required this.now});
  final AppState s;
  final ScheduleBrief brief;
  final DateTime now;
  @override
  State<_Phone> createState() => _PhoneState();
}

class _PhoneState extends State<_Phone> {
  int tab = 0;
  static const tabs = ['오늘', '일정', '준비물', '미션'];

  @override
  Widget build(BuildContext context) {
    final s = widget.s, b = widget.brief;
    final cm = _CommuteTexts(s);
    final Widget content = switch (tab) {
      0 => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: _gap([
          if (b.next != null)
            PCard(
              color: peach,
              padding: 16,
              radius: 22,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Pill(b.soonText, bg: const Color(0xFFFFB8A0), size: 12),
                  const SizedBox(height: 4),
                  Text(
                    '${fmt(b.next!.startMin)} ${b.next!.title} 가야 해!',
                    style: heading(24),
                  ),
                  if (b.next!.bring.isNotEmpty)
                    Text('가방에 ${b.next!.bring.join(' · ')}', style: body(13)),
                ],
              ),
            ),
          PCard(
            color: lavender,
            padding: 16,
            radius: 22,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${s.parentName} 메시지',
                        style: body(14, bold: true),
                      ),
                    ),
                    if (s.message != null)
                      Text(
                        _clock(s.message!.at),
                        style: body(11, color: const Color(0xFF665A80)),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                _MessageBubble(s, size: 14),
              ],
            ),
          ),
          PCard(
            color: butter,
            padding: 16,
            radius: 22,
            child: _titled(
              '오늘 할 일 · 미션',
              Column(
                children: _gap([
                  _todoRows(s, size: 14),
                  for (final m in s.missions.where((m) => !m.isTodo))
                    CheckRow(
                      done: m.done,
                      label: '${m.title} +${_won(m.reward)}',
                      size: 14,
                      onTap: m.done ? null : () => s.toggleMission(m),
                    ),
                ], 8),
              ),
            ),
          ),
        ], 12),
      ),
      1 => PCard(
        color: peach,
        padding: 16,
        radius: 22,
        child: _titled('오늘 일정', _ScheduleBody(s: s, b: b, tile: Colors.white)),
      ),
      2 => PCard(
        color: mint,
        padding: 16,
        radius: 22,
        child: _titled('준비물', _SuppliesBody(s: s, b: b, grid: false)),
      ),
      _ => PCard(
        color: butter,
        padding: 16,
        radius: 22,
        child: _titled(
          '${s.parentName} 미션',
          _MissionBody(s: s),
          trailing: const Text(
            '완료하면 용돈!',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: Color(0xFF8A5A00),
            ),
          ),
        ),
      ),
    };
    return Scaffold(
      backgroundColor: isDark(context)
          ? const Color(0xFF0E0D14)
          : const Color(0xFFEFF7FF),
      body: SafeArea(
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: isDark(context)
                      ? const [Color(0xFF241F3A), Color(0xFF0E0D14)]
                      : const [Color(0xFFCDE8FF), Color(0xFFEFF7FF)],
                ),
              ),
              child: Column(
                children: [
                  _TopBar(
                    s: s,
                    now: widget.now,
                    compact: true,
                    chip: coinYellow,
                  ),
                  const SizedBox(height: 12),
                  PCard(
                    color: Colors.white,
                    padding: 14,
                    radius: 24,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              '${s.parentName}가 집으로 오는 중',
                              style: body(14, bold: true),
                            ),
                            Text(
                              cm.updated,
                              style: body(11, color: const Color(0xFF4B5A78)),
                            ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        if (!cm.ready)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: Text(
                              '${s.parentName}의 위치를 기다리는 중이에요',
                              style: body(14),
                            ),
                          )
                        else ...[
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.baseline,
                            textBaseline: TextBaseline.alphabetic,
                            children: [
                              Text(cm.minutes, style: heading(38)),
                              const SizedBox(width: 8),
                              Flexible(
                                child: Text(
                                  cm.c!.arrived ? '' : '남았어 · 집까지 ${cm.km}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: body(14),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          BarGauge(progress: cm.progress),
                          Text(
                            '도착 예정 ${cm.arrival(widget.now)}',
                            style: body(11, color: const Color(0xFF4B5A78)),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
              child: Row(
                children: [
                  for (var i = 0; i < tabs.length; i++) ...[
                    if (i > 0) const SizedBox(width: 6),
                    Expanded(
                      child: Semantics(
                        button: true,
                        selected: i == tab,
                        child: GestureDetector(
                          onTap: () => setState(() => tab = i),
                          child: Container(
                            height: 44,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: i == tab ? accent : Colors.white,
                              borderRadius: BorderRadius.circular(99),
                            ),
                            child: Text(
                              tabs[i],
                              style: body(
                                14,
                                color: i == tab ? Colors.white : ink,
                                bold: i == tab,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                child: content,
              ),
            ),
            Container(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 10),
              decoration: const BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
              ),
              child: TextButton.icon(
                onPressed: () => _startCall(context, s),
                icon: const Icon(Icons.videocam_outlined),
                label: Text('${s.parentName}와 영상통화'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ───────────────────────── 설정 ─────────────────────────

class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('설정')),
    body: ListView(
      children: [
        ListTile(
          leading: const Icon(Icons.child_care),
          title: const Text('내 이름'),
          subtitle: Text(state.childName),
        ),
        ListTile(
          leading: const Icon(Icons.favorite_outline),
          title: const Text('연결된 부모'),
          subtitle: Text(state.parentName),
        ),
        ListTile(
          leading: const Icon(Icons.savings_outlined),
          title: const Text('모은 용돈 전체'),
          subtitle: Text(_won(state.balance)),
        ),
        const ThemeTile(),
        FamilySection(state: state),
        const ListTile(
          leading: Icon(Icons.notifications_none),
          title: Text('알림'),
          subtitle: Text('준비 중'),
        ),
        if (!state.demo)
          ListTile(
            leading: const Icon(Icons.logout),
            title: const Text('로그아웃'),
            onTap: () {
              Navigator.of(context).pop();
              state.signOut();
            },
          ),
      ],
    ),
  );
}

/// 어두운 화면(블랙 테마) 켜기/끄기.
class ThemeTile extends StatelessWidget {
  const ThemeTile({super.key});
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<ThemeMode>(
    valueListenable: themeMode,
    builder: (context, mode, _) => SwitchListTile(
      secondary: const Icon(Icons.dark_mode_outlined),
      title: const Text('블랙 테마'),
      subtitle: const Text('어두운 화면으로 바꿔요'),
      value: mode == ThemeMode.dark,
      onChanged: setDarkMode,
    ),
  );
}

/// 가족 구성원 목록과 초대(자녀 추가·부모 초대) 코드.
class FamilySection extends StatelessWidget {
  const FamilySection({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      const Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, 4),
        child: Text('가족', style: TextStyle(fontWeight: FontWeight.w700)),
      ),
      FutureBuilder<List<({String role, String name})>>(
        future: state.familyMembers(),
        builder: (context, snap) => Column(
          children: [
            for (final m in snap.data ?? const <({String role, String name})>[])
              ListTile(
                dense: true,
                leading: Icon(
                  m.role == 'parent' ? Icons.person : Icons.child_care,
                ),
                title: Text(m.name),
                trailing: Text(m.role == 'parent' ? '부모' : '자녀'),
              ),
          ],
        ),
      ),
      ListTile(
        leading: const Icon(Icons.person_add_alt_1),
        title: const Text('자녀 추가 · 부모 초대'),
        subtitle: Text(
          '초대코드  ${state.inviteCode.isEmpty ? '-' : state.inviteCode}',
        ),
        trailing: const Icon(Icons.copy),
        onTap: () {
          Clipboard.setData(ClipboardData(text: state.inviteCode));
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                '초대코드를 복사했어요. 새 기기에서 앱을 열고 가입한 뒤 "초대코드로 합류"에 붙여넣고 역할(자녀/부모)을 고르면 돼요.',
              ),
            ),
          );
        },
      ),
    ],
  );
}
