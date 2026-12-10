import 'dart:async';

import 'package:flutter/foundation.dart';

import 'models.dart';

/// 임시 데모 상태. 이후 서버(부모 앱 연동)로 교체한다.
class AppState extends ChangeNotifier {
  AppState() {
    // 데모: 부모가 집으로 이동하는 것을 흉내낸다.
    _timer = Timer.periodic(const Duration(seconds: 2), (_) {
      if (!commute.arrived) {
        commute.remainingMeters = (commute.remainingMeters - 120).clamp(
          0,
          commute.totalMeters,
        );
        notifyListeners();
      }
    });
  }
  Timer? _timer;

  String childName = '하준';
  String parentName = '엄마';
  int balance = 3000;

  final commute = Commute(totalMeters: 12000, remainingMeters: 9000);

  final missions = <Mission>[
    Mission(title: '수학 문제집 2쪽 풀기', items: ['수학 문제집', '연필'], reward: 500),
    Mission(title: '빨래 개기', reward: 1000),
    Mission(title: '내일 영어학원 가방 챙기기', items: ['영어 교재', '단어장'], reward: 0),
  ];

  final schedule = <ScheduleEntry>[
    for (final d in [1, 3, 5])
      ScheduleEntry(
        weekday: d,
        startMin: 16 * 60,
        endMin: 17 * 60 + 30,
        title: '영어학원',
        bring: ['영어 교재', '단어장'],
      ),
    for (final d in [2, 4])
      ScheduleEntry(
        weekday: d,
        startMin: 15 * 60 + 30,
        endMin: 17 * 60,
        title: '태권도',
        bring: ['도복'],
      ),
  ];

  void toggleMission(Mission m) {
    m.done = !m.done;
    balance += m.done ? m.reward : -m.reward;
    notifyListeners();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}
