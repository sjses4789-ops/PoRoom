import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'call.dart';
import 'geo.dart';
import 'models.dart';
import 'repo.dart';

enum Stage { loading, signedOut, needFamily, ready, recovery }

/// 앱 전체 상태. 서버 설정이 없으면 데모 데이터로 동작한다.
class AppState extends ChangeNotifier {
  AppState({Repo? repo}) : repo = repo {
    if (repo == null) {
      _startDemo();
    } else {
      _sub = repo.db.auth.onAuthStateChange.listen((e) {
        if (e.event == AuthChangeEvent.passwordRecovery) {
          _recovery = true;
          stage = Stage.recovery;
          notifyListeners();
          return;
        }
        refresh();
      });
      refresh();
    }
  }

  final Repo? repo;
  bool get demo => repo == null;

  Stage stage = Stage.loading;
  Profile? profile;
  String? error;
  String? notice;
  bool busy = false;

  String childName = '아이';
  String parentName = '부모';
  String inviteCode = '';
  int balance = 0; // 누적 잔액
  int monthAllowance = 0; // 이번 달 받은 용돈
  ParentMessage? message;
  final Set<String> packed = {}; // 챙긴 준비물(이 기기에서만 기억)

  void togglePacked(String item) {
    packed.contains(item) ? packed.remove(item) : packed.add(item);
    notifyListeners();
  }

  List<Mission> missions = [];
  List<ScheduleEntry> schedule = [];
  Map<String, dynamic>? _places, _loc;
  DateTime? locUpdatedAt;

  CallService? call; // 영상통화(서버 연결 시에만)
  final List<StreamSubscription> _subs = [];
  StreamSubscription? _sub, _gps;
  Timer? _timer;
  bool sharingLocation = false;

  bool get isParent => profile?.isParent ?? false;

  // ── 귀가 정보 ──
  Commute? get commute {
    if (demo) return _demoCommute;
    final p = _places, l = _loc;
    if (p == null || l == null) return null;
    if (p['work_lat'] == null || p['home_lat'] == null) return null;
    double d(String k) => (p[k] as num).toDouble();
    final total = distanceMeters(
      d('work_lat'),
      d('work_lng'),
      d('home_lat'),
      d('home_lng'),
    );
    final rest = distanceMeters(
      (l['lat'] as num).toDouble(),
      (l['lng'] as num).toDouble(),
      d('home_lat'),
      d('home_lng'),
    );
    return Commute(
      totalMeters: total,
      remainingMeters: rest.clamp(0, total).toDouble(),
    );
  }

  // ── 로그인/가족 ──
  /// 가족 구성원 목록(설정 화면용).
  Future<List<({String role, String name})>> familyMembers() async {
    if (repo == null || profile == null) {
      return [
        (role: 'parent', name: parentName),
        (role: 'child', name: childName),
      ];
    }
    return repo!.members(profile!.familyId);
  }

  bool _recovery = false;

  /// 재설정 링크로 들어온 뒤 새 비밀번호를 저장하고 정상 흐름으로 돌아간다.
  Future<bool> saveNewPassword(String pw) async {
    notice = null;
    busy = true;
    notifyListeners();
    final ok = await _guard(() async {
      await repo!.setNewPassword(pw);
      return true;
    });
    busy = false;
    if (ok == true) {
      _recovery = false;
      await refresh();
    } else {
      notifyListeners();
    }
    return ok == true;
  }

  Future<void> refresh() async {
    if (_recovery) return;
    final r = repo!;
    if (r.userId == null) {
      _cancel();
      profile = null;
      stage = Stage.signedOut;
      notifyListeners();
      return;
    }
    try {
      profile = await r.profile();
      if (profile == null) {
        stage = Stage.needFamily;
      } else {
        await _load(profile!);
        stage = Stage.ready;
      }
    } catch (e) {
      error = '$e';
    }
    notifyListeners();
  }

  Future<void> _load(Profile p) async {
    _cancel();
    final r = repo!, f = p.familyId;
    inviteCode = await r.inviteCode(f);
    childName = (await r.otherName(f, 'child')) ?? '아이';
    parentName = (await r.otherName(f, 'parent')) ?? '부모';
    void watch<T>(Stream<T> s, void Function(T) fn) => _subs.add(
      s.listen((v) {
        fn(v);
        notifyListeners();
      }),
    );
    watch(r.missions(f), (v) => missions = v);
    watch(r.schedule(f), (v) => schedule = v);
    watch(r.allowance(f), (rows) {
      final now = DateTime.now();
      balance = 0;
      monthAllowance = 0;
      for (final row in rows) {
        final amt = row['amount'] as int;
        balance += amt;
        final at = DateTime.tryParse('${row['created_at']}')?.toLocal();
        if (at != null &&
            at.year == now.year &&
            at.month == now.month &&
            amt > 0) {
          monthAllowance += amt;
        }
      }
    });
    watch(r.latestMessage(f), (v) => message = v);
    try {
      final c = CallService(r, p);
      await c.init();
      call = c;
    } catch (e) {
      debugPrint('call init failed: $e'); // 통화 기능만 꺼지고 나머지는 동작
    }
    watch(r.places(f), (v) => _places = v);
    watch(r.parentLocation(f), (v) {
      _loc = v;
      locUpdatedAt = v == null ? null : DateTime.tryParse('${v['updated_at']}');
    });
  }

  void _cancel() {
    for (final s in _subs) {
      s.cancel();
    }
    _subs.clear();
    _gps?.cancel();
    _gps = null;
    sharingLocation = false;
    call?.dispose();
    call = null;
  }

  void fail(String msg) {
    error = msg;
    notifyListeners();
  }

  Future<T?> _guard<T>(Future<T> Function() f) async {
    error = null;
    try {
      return await f();
    } on AuthException catch (e) {
      error = e.message;
    } on PostgrestException catch (e) {
      error = e.message;
    } catch (e) {
      error = '$e';
    }
    notifyListeners();
    return null;
  }

  void clearMessages() {
    error = null;
    notice = null;
    notifyListeners();
  }

  /// 재설정 코드 메일 보내기. 성공하면 true.
  Future<bool> sendResetCode(String email) async {
    notice = null;
    busy = true;
    notifyListeners();
    final ok = await _guard(() async {
      await repo!.sendResetCode(email);
      return true;
    });
    busy = false;
    notifyListeners();
    return ok == true;
  }

  Future<void> resetWithCode(String email, String code, String pw) async {
    busy = true;
    notifyListeners();
    await _guard(() => repo!.resetWithCode(email, code, pw));
    busy = false;
    await refresh();
  }

  Future<void> signIn(String e, String pw) async {
    notice = null;
    busy = true;
    notifyListeners();
    await _guard(() => repo!.signIn(e, pw));
    busy = false;
    await refresh();
  }

  Future<void> signUp(String e, String pw) async {
    notice = null;
    busy = true;
    notifyListeners();
    final signedIn = await _guard(() => repo!.signUp(e, pw));
    busy = false;
    if (signedIn == false) {
      notice = '가입 메일을 보냈어요. 메일의 확인 링크를 누른 뒤 로그인해 주세요.';
    }
    await refresh();
  }

  Future<void> signOut() async {
    await repo?.signOut();
    await refresh();
  }

  Future<void> createFamily(String name) async {
    await _guard(() => repo!.createFamily(name));
    await refresh();
  }

  Future<void> joinFamily(String code, String name, String role) async {
    await _guard(() => repo!.joinFamily(code, name, role));
    await refresh();
  }

  // ── 아이 ──
  Future<void> toggleMission(Mission m) async {
    if (m.done) return; // 완료 취소 불가(용돈 중복 적립 방지)
    if (demo) {
      m.done = true;
      balance += m.reward;
      monthAllowance += m.reward;
      notifyListeners();
      return;
    }
    await _guard(() => repo!.completeMission(m.id!));
  }

  // ── 부모 ──
  Future<void> addMission(String title, int reward, List<String> items) =>
      _guard(() => repo!.addMission(profile!.familyId, title, reward, items));

  Future<void> addSchedule(ScheduleEntry e) =>
      _guard(() => repo!.addSchedule(profile!.familyId, e));

  Future<void> sendMessage(String body) =>
      _guard(() => repo!.sendMessage(profile!.familyId, body));

  Future<void> payAllowance(int amount, String reason) =>
      _guard(() => repo!.payAllowance(profile!.familyId, amount, reason));

  Future<bool> _ensureGps() async {
    var perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) {
      perm = await Geolocator.requestPermission();
    }
    final ok =
        perm == LocationPermission.whileInUse ||
        perm == LocationPermission.always;
    if (!ok) {
      error = '위치 권한이 필요해요';
      notifyListeners();
    }
    return ok;
  }

  /// 지금 위치를 회사/집으로 저장한다. which: 'work' | 'home'
  Future<void> setPlaceHere(String which) async {
    if (!await _ensureGps()) return;
    final p = await Geolocator.getCurrentPosition();
    await _guard(
      () => repo!.setPlace(profile!.familyId, which, p.latitude, p.longitude),
    );
  }

  /// 귀가 위치 공유 켜기/끄기.
  Future<void> setSharing(bool on) async {
    _gps?.cancel();
    _gps = null;
    sharingLocation = false;
    if (on && await _ensureGps()) {
      sharingLocation = true;
      _gps =
          Geolocator.getPositionStream(
            locationSettings: const LocationSettings(distanceFilter: 50),
          ).listen(
            (p) => _guard(
              () => repo!.publishLocation(
                profile!.familyId,
                p.latitude,
                p.longitude,
              ),
            ),
          );
    }
    notifyListeners();
  }

  // ── 데모 ──
  Commute? _demoCommute;
  void _startDemo() {
    stage = Stage.ready;
    childName = '하준';
    parentName = '엄마';
    balance = 3000;
    monthAllowance = 8500;
    message = ParentMessage(
      '하준아, 학원 다녀와서 같이 저녁 먹자! 숙제 먼저 끝내놓으면 최고~',
      DateTime.now(),
    );
    _demoCommute = Commute(totalMeters: 12000, remainingMeters: 9000);
    missions = [
      Mission(title: '수학 익힘책 2쪽', items: ['수학 익힘책', '연필']),
      Mission(title: '빨래 걷어서 개기'),
      Mission(title: '빨래 개기', reward: 1000),
      Mission(title: '책가방 정리', reward: 500),
    ];
    // 데모 일정은 지금 시각 기준으로 만든다(언제 열어도 "N분 뒤 ○○"가 보이게).
    final n = DateTime.now();
    final m = n.hour * 60 + n.minute;
    int c(int v) => v.clamp(0, 1439);
    final tomorrow = n.weekday % 7 + 1;
    schedule = [
      ScheduleEntry(
        weekday: n.weekday,
        startMin: c(m - 130),
        endMin: c(m - 40),
        title: '태권도',
        bring: const ['도복', '띠'],
      ),
      ScheduleEntry(
        weekday: n.weekday,
        startMin: c(m + 20),
        endMin: c(m + 80),
        title: '영어학원',
        bring: const ['영어 교재', '단어장', '필통', '물통'],
      ),
      ScheduleEntry(
        weekday: n.weekday,
        startMin: c(m + 100),
        endMin: c(m + 140),
        title: '엄마랑 저녁',
      ),
      ScheduleEntry(
        weekday: tomorrow,
        startMin: 960,
        endMin: 1050,
        title: '태권도',
        bring: const ['도복', '띠'],
      ),
    ];
    _timer = Timer.periodic(const Duration(seconds: 2), (_) {
      final c = _demoCommute!;
      if (!c.arrived) {
        c.remainingMeters = (c.remainingMeters - 120)
            .clamp(0, c.totalMeters)
            .toDouble();
        notifyListeners();
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _sub?.cancel();
    _cancel();
    super.dispose();
  }
}
