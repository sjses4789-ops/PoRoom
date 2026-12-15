import 'package:supabase_flutter/supabase_flutter.dart';

import 'models.dart';

class Profile {
  Profile(this.userId, this.familyId, this.role, this.name);
  final String userId, familyId, role, name;
  bool get isParent => role == 'parent';
}

/// Supabase 접근을 한곳에 모은 계층.
class Repo {
  Repo(this.db);
  final SupabaseClient db;

  String? get userId => db.auth.currentUser?.id;

  /// 가입 직후 로그인 상태(세션)가 생겼는지 돌려준다. 메일 인증이 켜져 있으면 false.
  Future<bool> signUp(String email, String pw) async =>
      (await db.auth.signUp(email: email, password: pw)).session != null;
  Future<void> signIn(String email, String pw) =>
      db.auth.signInWithPassword(email: email, password: pw);

  /// 비밀번호 재설정 메일 발송. 메일의 6자리 코드(또는 링크)로 재설정한다.
  Future<void> sendResetCode(String email) => db.auth.resetPasswordForEmail(
    email,
    redirectTo: 'homeroad://login-callback/',
  );

  /// 메일 링크로 앱이 열린 뒤 새 비밀번호를 저장한다.
  Future<void> setNewPassword(String pw) =>
      db.auth.updateUser(UserAttributes(password: pw));

  /// 메일로 받은 코드를 확인하고 새 비밀번호로 바꾼다(성공하면 로그인된 상태가 된다).
  Future<void> resetWithCode(String email, String code, String newPw) async {
    await db.auth.verifyOTP(email: email, token: code, type: OtpType.recovery);
    await db.auth.updateUser(UserAttributes(password: newPw));
  }

  Future<void> signOut() => db.auth.signOut();

  Future<String> createFamily(String name) async =>
      (await db.rpc('create_family', params: {'p_name': name})) as String;
  Future<void> joinFamily(String code, String name, String role) => db.rpc(
    'join_family',
    params: {'p_code': code, 'p_name': name, 'p_role': role},
  );

  Future<Profile?> profile() async {
    final id = userId;
    if (id == null) return null;
    final r = await db.from('members').select().eq('user_id', id).maybeSingle();
    if (r == null) return null;
    return Profile(id, r['family_id'], r['role'], r['display_name']);
  }

  Future<String> inviteCode(String familyId) async => (await db
      .from('families')
      .select('invite_code')
      .eq('id', familyId)
      .single())['invite_code'];

  /// 가족 구성원 목록(역할, 이름).
  Future<List<({String role, String name})>> members(String familyId) async {
    final r = await db
        .from('members')
        .select('role, display_name')
        .eq('family_id', familyId)
        .order('created_at');
    return [
      for (final m in r)
        (role: m['role'] as String, name: m['display_name'] as String),
    ];
  }

  Future<String?> otherName(String familyId, String role) async {
    final r = await db
        .from('members')
        .select('display_name')
        .eq('family_id', familyId)
        .eq('role', role)
        .limit(1);
    return r.isEmpty ? null : r.first['display_name'] as String;
  }

  // ── 실시간 스트림 ──
  Stream<List<Mission>> missions(String f) => db
      .from('missions')
      .stream(primaryKey: ['id'])
      .eq('family_id', f)
      .order('created_at')
      .map(
        (rows) => [
          for (final r in rows)
            Mission(
              id: r['id'],
              title: r['title'],
              items: List<String>.from(r['items'] ?? const []),
              reward: r['reward'],
              done: r['done'],
            ),
        ],
      );

  Stream<List<ScheduleEntry>> schedule(String f) => db
      .from('schedule')
      .stream(primaryKey: ['id'])
      .eq('family_id', f)
      .map(
        (rows) => [
          for (final r in rows)
            ScheduleEntry(
              weekday: r['weekday'],
              startMin: r['start_min'],
              endMin: r['end_min'],
              title: r['title'],
              bring: List<String>.from(r['bring'] ?? const []),
            ),
        ],
      );

  Stream<Map<String, dynamic>?> places(String f) => db
      .from('places')
      .stream(primaryKey: ['family_id'])
      .eq('family_id', f)
      .map((r) => r.isEmpty ? null : r.first);

  Stream<Map<String, dynamic>?> parentLocation(String f) => db
      .from('parent_location')
      .stream(primaryKey: ['family_id'])
      .eq('family_id', f)
      .map((r) => r.isEmpty ? null : r.first);

  /// 용돈 기록 전체(합계·이번 달 합계는 호출한 쪽에서 계산).
  Stream<List<Map<String, dynamic>>> allowance(String f) =>
      db.from('allowance_log').stream(primaryKey: ['id']).eq('family_id', f);

  Stream<ParentMessage?> latestMessage(String f) => db
      .from('messages')
      .stream(primaryKey: ['id'])
      .eq('family_id', f)
      .order('created_at', ascending: false)
      .limit(1)
      .map(
        (r) => r.isEmpty
            ? null
            : ParentMessage(
                r.first['body'],
                DateTime.parse(r.first['created_at']).toLocal(),
              ),
      );

  // ── 영상통화 ──
  /// 가족의 가장 최근 통화 요청(실시간).
  Stream<Map<String, dynamic>?> latestCall(String f) => db
      .from('calls')
      .stream(primaryKey: ['id'])
      .eq('family_id', f)
      .order('created_at', ascending: false)
      .limit(1)
      .map((r) => r.isEmpty ? null : r.first);

  Future<String> createCall(String f, String kind) async =>
      (await db
              .from('calls')
              .insert({'family_id': f, 'kind': kind, 'requested_by': userId})
              .select('id')
              .single())['id']
          as String;

  /// status: accepted | declined | ended (RLS가 허용 범위를 제한한다)
  Future<void> setCallStatus(String id, String status) =>
      db.from('calls').update({'status': status}).eq('id', id);

  RealtimeChannel signalChannel(String callId) => db.channel('call-$callId');

  // ── 쓰기 ──
  Future<void> completeMission(String id) =>
      db.rpc('complete_mission', params: {'p_id': id});

  Future<void> addMission(
    String f,
    String title,
    int reward,
    List<String> items,
  ) => db.from('missions').insert({
    'family_id': f,
    'title': title,
    'reward': reward,
    'items': items,
  });

  Future<void> addSchedule(String f, ScheduleEntry e) =>
      db.from('schedule').insert({
        'family_id': f,
        'weekday': e.weekday,
        'start_min': e.startMin,
        'end_min': e.endMin,
        'title': e.title,
        'bring': e.bring,
      });

  Future<void> setPlace(String f, String which, double lat, double lng) => db
      .from('places')
      .upsert({'family_id': f, '${which}_lat': lat, '${which}_lng': lng});

  Future<void> publishLocation(String f, double lat, double lng) =>
      db.from('parent_location').upsert({
        'family_id': f,
        'lat': lat,
        'lng': lng,
        'updated_at': DateTime.now().toUtc().toIso8601String(),
      });

  Future<void> sendMessage(String f, String body) => db.from('messages').insert(
    {'family_id': f, 'sender': userId, 'body': body},
  );

  Future<void> payAllowance(String f, int amount, String reason) => db
      .from('allowance_log')
      .insert({'family_id': f, 'amount': amount, 'reason': reason});
}
