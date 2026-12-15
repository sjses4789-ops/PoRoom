import 'package:flutter/material.dart';

import 'app_state.dart';
import 'dashboard.dart';
import 'models.dart';
import 'schedule.dart';

/// 부모용 화면: 초대코드, 위치 공유, 장소 설정, 미션·일정·용돈 입력.
class ParentPage extends StatelessWidget {
  const ParentPage({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: state,
    builder: (context, _) => Scaffold(
      appBar: AppBar(
        title: Text('${state.parentName}의 설정'),
        actions: [
          TextButton(onPressed: state.signOut, child: const Text('로그아웃')),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Card(child: FamilySection(state: state)),
          const Card(child: ThemeTile()),
          Card(
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.videocam),
                  title: const Text('아이와 영상통화'),
                  subtitle: const Text('아이가 수락하면 연결돼요'),
                  onTap: () => _call(context, 'video'),
                ),
                ListTile(
                  leading: const Icon(Icons.visibility),
                  title: const Text('아이 카메라 확인'),
                  subtitle: const Text('아이가 수락하면 방 화면만 볼 수 있어요'),
                  onTap: () => _call(context, 'camera'),
                ),
                ListTile(
                  leading: const Icon(Icons.chat_bubble_outline),
                  title: const Text('아이에게 메시지 보내기'),
                  onTap: () => _sendMessage(context),
                ),
              ],
            ),
          ),
          if (state.error != null)
            Text(state.error!, style: const TextStyle(color: Colors.red)),
          Card(
            child: Column(
              children: [
                SwitchListTile(
                  secondary: const Icon(Icons.my_location),
                  title: const Text('내 위치를 아이에게 공유'),
                  subtitle: const Text('귀가 게이지에 사용돼요. 끄면 공유가 멈춰요'),
                  value: state.sharingLocation,
                  onChanged: state.setSharing,
                ),
                ListTile(
                  leading: const Icon(Icons.business),
                  title: const Text('지금 위치를 회사로 저장'),
                  onTap: () => state.setPlaceHere('work'),
                ),
                ListTile(
                  leading: const Icon(Icons.home),
                  title: const Text('지금 위치를 집으로 저장'),
                  onTap: () => state.setPlaceHere('home'),
                ),
              ],
            ),
          ),
          Card(
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.add_task),
                  title: const Text('미션 추가'),
                  onTap: () => _addMission(context),
                ),
                for (final m in state.missions)
                  ListTile(
                    dense: true,
                    leading: Icon(
                      m.done
                          ? Icons.check_circle
                          : Icons.radio_button_unchecked,
                    ),
                    title: Text(m.title),
                    subtitle: Text('보상 ${m.reward}원'),
                  ),
              ],
            ),
          ),
          Card(
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.calendar_month),
                  title: const Text('일정 추가'),
                  onTap: () => _addSchedule(context),
                ),
                for (final e in state.schedule)
                  ListTile(
                    dense: true,
                    title: Text(
                      '${weekdayName(e.weekday)} ${fmt(e.startMin)}~${fmt(e.endMin)} ${e.title}',
                    ),
                  ),
              ],
            ),
          ),
          Card(
            child: ListTile(
              leading: const Icon(Icons.savings),
              title: Text('용돈 잔액 ${state.balance}원'),
              trailing: TextButton(
                onPressed: () => _pay(context),
                child: const Text('용돈 주기'),
              ),
            ),
          ),
        ],
      ),
    ),
  );

  Future<List<String>?> _form(
    BuildContext c,
    String title,
    List<String> labels, {
    List<String> initial = const [],
  }) {
    final ctrls = [
      for (var i = 0; i < labels.length; i++)
        TextEditingController(text: i < initial.length ? initial[i] : ''),
    ];
    return showDialog<List<String>>(
      context: c,
      builder: (_) => AlertDialog(
        title: Text(title),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (var i = 0; i < labels.length; i++)
              TextField(
                controller: ctrls[i],
                decoration: InputDecoration(labelText: labels[i]),
              ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c),
            child: const Text('취소'),
          ),
          FilledButton(
            onPressed: () =>
                Navigator.pop(c, [for (final t in ctrls) t.text.trim()]),
            child: const Text('저장'),
          ),
        ],
      ),
    );
  }

  List<String> _list(String s) =>
      s.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList();

  void _call(BuildContext c, String kind) {
    final call = state.call;
    if (call == null) {
      state.fail('통화 기능을 준비하지 못했어요. 앱을 다시 열어 주세요');
      return;
    }
    call.start(kind);
  }

  Future<void> _sendMessage(BuildContext c) async {
    final v = await _form(c, '아이에게 메시지', ['내용 (500자 이내)']);
    if (v == null || v[0].isEmpty) return;
    await state.sendMessage(v[0]);
  }

  Future<void> _addMission(BuildContext c) async {
    final v = await _form(c, '미션 추가', ['할 일', '보상(원, 없으면 0)', '준비물(쉼표로 구분)']);
    if (v == null || v[0].isEmpty) return;
    await state.addMission(v[0], int.tryParse(v[1]) ?? 0, _list(v[2]));
  }

  Future<void> _addSchedule(BuildContext c) async {
    final v = await _form(c, '일정 추가', [
      '이름(예: 영어학원)',
      '요일 (월~일)',
      '시작 (예: 16:00)',
      '끝 (예: 17:30)',
      '준비물(쉼표로 구분)',
    ]);
    if (v == null || v[0].isEmpty) return;
    final wd = '월화수목금토일'.indexOf(v[1]) + 1;
    final s = _parseTime(v[2]), e = _parseTime(v[3]);
    if (wd == 0 || s == null || e == null || e <= s) {
      state.fail('요일/시간 형식을 확인해 주세요');
      return;
    }
    await state.addSchedule(
      ScheduleEntry(
        weekday: wd,
        startMin: s,
        endMin: e,
        title: v[0],
        bring: _list(v[4]),
      ),
    );
  }

  int? _parseTime(String t) {
    final m = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(t);
    if (m == null) return null;
    final h = int.parse(m[1]!), mi = int.parse(m[2]!);
    return h > 24 || mi > 59 ? null : h * 60 + mi;
  }

  Future<void> _pay(BuildContext c) async {
    final v = await _form(c, '용돈 주기', ['금액(원)', '이유']);
    final amt = int.tryParse(v?[0] ?? '');
    if (amt == null || amt <= 0) return;
    await state.payAllowance(amt, v![1].isEmpty ? '용돈' : v[1]);
  }
}
