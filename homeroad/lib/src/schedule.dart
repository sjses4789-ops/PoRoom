import 'models.dart';

String fmt(int min) =>
    '${(min ~/ 60).toString().padLeft(2, '0')}:${(min % 60).toString().padLeft(2, '0')}';

const _wd = ['월', '화', '수', '목', '금', '토', '일'];
String weekdayName(int w) => _wd[(w - 1) % 7];

/// 지금 일정 / 다음 일정 / 내일 일정 문구를 만든다.
class ScheduleBrief {
  ScheduleBrief(this.now, this.next, this.tomorrow);
  final ScheduleEntry? now;
  final ScheduleEntry? next;
  final List<ScheduleEntry> tomorrow;

  static ScheduleBrief of(List<ScheduleEntry> all, DateTime t) {
    final min = t.hour * 60 + t.minute;
    final today = all.where((e) => e.weekday == t.weekday).toList()
      ..sort((a, b) => a.startMin.compareTo(b.startMin));
    ScheduleEntry? now, next;
    for (final e in today) {
      if (min >= e.startMin && min < e.endMin) now = e;
      if (e.startMin > min && next == null) next = e;
    }
    final tw = t.weekday % 7 + 1;
    final tm = all.where((e) => e.weekday == tw).toList()
      ..sort((a, b) => a.startMin.compareTo(b.startMin));
    return ScheduleBrief(now, next, tm);
  }

  String get headline {
    if (now != null) return '지금은 ${now!.title} 시간이야 (~${fmt(now!.endMin)})';
    if (next != null) return '${fmt(next!.startMin)}에 ${next!.title} 갈 시간이야';
    return '오늘 남은 일정은 없어!';
  }

  String get tomorrowLine => tomorrow.isEmpty
      ? '내일은 일정이 없는 날이야'
      : '내일은 ${tomorrow.map((e) => '${fmt(e.startMin)} ${e.title}').join(', ')}';
}
