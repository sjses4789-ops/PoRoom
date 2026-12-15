class Mission {
  Mission({
    this.id,
    required this.title,
    this.items = const [],
    this.reward = 0,
    this.done = false,
  });
  final String? id;
  final String title;
  final List<String> items; // 준비물
  final int reward; // 용돈(원)
  bool done;
  bool get isTodo => reward == 0; // 보상 없는 것은 '할 일', 있는 것은 '엄마 미션'
}

class ScheduleEntry {
  const ScheduleEntry({
    required this.weekday, // 1=월 … 7=일
    required this.startMin,
    required this.endMin,
    required this.title,
    this.bring = const [],
  });
  final int weekday;
  final int startMin;
  final int endMin;
  final String title;
  final List<String> bring;
}

class Commute {
  Commute({
    required this.totalMeters,
    required this.remainingMeters,
    this.speedMps = 8.3,
  });
  final double totalMeters;
  double remainingMeters;
  final double speedMps; // 예상 평균 속도(≈30km/h)

  double get progress =>
      totalMeters == 0 ? 1 : (1 - remainingMeters / totalMeters).clamp(0, 1);
  Duration get eta => Duration(seconds: (remainingMeters / speedMps).round());
  bool get arrived => remainingMeters <= 30;
}

class ParentMessage {
  const ParentMessage(this.body, this.at);
  final String body;
  final DateTime at;
}
