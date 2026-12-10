import 'package:flutter/material.dart';

import 'app_state.dart';
import 'schedule.dart';

/// 아이용 대시보드: 모든 내용을 한 화면에 표시한다(설정만 별도 화면).
class Dashboard extends StatelessWidget {
  const Dashboard({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) {
        final brief = ScheduleBrief.of(state.schedule, DateTime.now());
        return Scaffold(
          appBar: AppBar(
            title: Text('${state.childName}의 하루'),
            actions: [
              IconButton(
                icon: const Icon(Icons.settings),
                onPressed: () => Navigator.of(
                  context,
                ).push(MaterialPageRoute(builder: (_) => const SettingsPage())),
              ),
            ],
          ),
          body: LayoutBuilder(
            builder: (context, c) {
              final wide = c.maxWidth > 700; // 태블릿: 2열
              final cards = [
                _CommuteCard(state: state),
                _ScheduleCard(brief: brief),
                _MissionCard(state: state),
                _ContactCard(state: state),
              ];
              return SingleChildScrollView(
                padding: const EdgeInsets.all(12),
                child: wide
                    ? Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Column(
                              children: [cards[0], cards[1], cards[3]],
                            ),
                          ),
                          Expanded(child: cards[2]),
                        ],
                      )
                    : Column(children: cards),
              );
            },
          ),
        );
      },
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.title, required this.icon, required this.child});
  final String title;
  final IconData icon;
  final Widget child;
  @override
  Widget build(BuildContext context) => Card(
    margin: const EdgeInsets.all(6),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon),
              const SizedBox(width: 8),
              Text(title, style: Theme.of(context).textTheme.titleMedium),
            ],
          ),
          const SizedBox(height: 12),
          child,
        ],
      ),
    ),
  );
}

class _CommuteCard extends StatelessWidget {
  const _CommuteCard({required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final c = state.commute;
    final km = (c.remainingMeters / 1000).toStringAsFixed(1);
    final mins = c.eta.inMinutes;
    return _Card(
      title: '${state.parentName}가 오는 중',
      icon: Icons.directions_car,
      child: Column(
        children: [
          Row(
            children: [
              const Icon(Icons.business, size: 20),
              Expanded(
                child: LayoutBuilder(
                  builder: (_, box) {
                    final x = (box.maxWidth - 28) * c.progress;
                    return SizedBox(
                      height: 36,
                      child: Stack(
                        alignment: Alignment.centerLeft,
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(8),
                            child: LinearProgressIndicator(
                              value: c.progress,
                              minHeight: 16,
                            ),
                          ),
                          Positioned(
                            left: x,
                            child: const Icon(Icons.directions_car, size: 28),
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ),
              const Icon(Icons.home, size: 20),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            c.arrived ? '도착했어! 🎉' : '집까지 $km km · 약 $mins분 남았어',
            style: Theme.of(context).textTheme.titleLarge,
          ),
        ],
      ),
    );
  }
}

class _ScheduleCard extends StatelessWidget {
  const _ScheduleCard({required this.brief});
  final ScheduleBrief brief;
  @override
  Widget build(BuildContext context) {
    final bring = (brief.next ?? brief.now)?.bring ?? const [];
    return _Card(
      title: '일정',
      icon: Icons.schedule,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(brief.headline, style: Theme.of(context).textTheme.titleMedium),
          if (bring.isNotEmpty) Text('준비물: ${bring.join(', ')}'),
          const SizedBox(height: 8),
          Text(brief.tomorrowLine),
        ],
      ),
    );
  }
}

class _MissionCard extends StatelessWidget {
  const _MissionCard({required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) => _Card(
    title: '오늘의 미션 · 용돈 ${state.balance}원',
    icon: Icons.flag,
    child: Column(
      children: [
        for (final m in state.missions)
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            value: m.done,
            onChanged: (_) => state.toggleMission(m),
            title: Text(
              m.title,
              style: TextStyle(
                decoration: m.done ? TextDecoration.lineThrough : null,
              ),
            ),
            subtitle: Text(
              [
                if (m.items.isNotEmpty) '준비물: ${m.items.join(', ')}',
                if (m.reward > 0) '보상 ${m.reward}원',
              ].join(' · '),
            ),
          ),
      ],
    ),
  );
}

class _ContactCard extends StatelessWidget {
  const _ContactCard({required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) => _Card(
    title: '${state.parentName}와 연결',
    icon: Icons.favorite,
    child: Row(
      children: [
        Expanded(
          child: FilledButton.icon(
            icon: const Icon(Icons.videocam),
            label: const Text('영상통화 요청'),
            onPressed: () => _soon(context, '영상통화(양쪽 동의 후 연결)'),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: OutlinedButton.icon(
            icon: const Icon(Icons.visibility),
            label: const Text('카메라 확인 허용'),
            onPressed: () => _soon(context, '부모의 집 카메라 확인(아이 동의 필요)'),
          ),
        ),
      ],
    ),
  );
  void _soon(BuildContext c, String what) =>
      ScaffoldMessenger.of(c)
          .showSnackBar(SnackBar(content: Text('$what — 준비 중이에요')));
}

class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('설정')),
    body: ListView(
      children: const [
        ListTile(
          leading: Icon(Icons.business),
          title: Text('회사 위치'),
          subtitle: Text('준비 중'),
        ),
        ListTile(
          leading: Icon(Icons.calendar_month),
          title: Text('시간표·일정'),
          subtitle: Text('준비 중'),
        ),
        ListTile(
          leading: Icon(Icons.checklist),
          title: Text('미션·용돈'),
          subtitle: Text('준비 중'),
        ),
        ListTile(
          leading: Icon(Icons.videocam),
          title: Text('통화·카메라 동의'),
          subtitle: Text('준비 중'),
        ),
      ],
    ),
  );
}
