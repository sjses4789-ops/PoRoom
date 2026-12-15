import 'package:flutter/material.dart';

import 'app_state.dart';
import 'theme.dart';

enum _Mode { home, login, signup, forgot }

/// 로그인 전 첫 화면: [로그인하기]·[가입하기] 두 카드 → 각 화면.
class AuthPage extends StatefulWidget {
  const AuthPage({super.key, required this.state});
  final AppState state;
  @override
  State<AuthPage> createState() => _AuthPageState();
}

class _AuthPageState extends State<AuthPage> {
  _Mode mode = _Mode.home;
  final email = TextEditingController();
  final pw = TextEditingController();
  final pw2 = TextEditingController();
  final code = TextEditingController();
  String? localError;
  bool codeSent = false;

  AppState get s => widget.state;

  @override
  void dispose() {
    email.dispose();
    pw.dispose();
    pw2.dispose();
    code.dispose();
    super.dispose();
  }

  void go(_Mode m) {
    s.clearMessages();
    setState(() {
      mode = m;
      localError = null;
      codeSent = false;
      pw.clear();
      pw2.clear();
      code.clear();
    });
  }

  static final _mail = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');

  /// 입력 검사. 문제가 있으면 안내 문구를 돌려준다.
  String? _check({
    bool needEmail = true,
    bool needPw = true,
    bool confirm = false,
  }) {
    if (needEmail && !_mail.hasMatch(email.text.trim()))
      return '이메일 주소를 정확히 입력해 주세요';
    if (needPw && pw.text.length < 6) return '비밀번호는 6자 이상이에요';
    if (confirm && pw.text != pw2.text) return '비밀번호가 서로 달라요. 다시 확인해 주세요';
    return null;
  }

  void _submit(String? err, VoidCallback ok) {
    setState(() => localError = err);
    if (err == null) ok();
  }

  Widget _field(
    TextEditingController c,
    String label, {
    bool secret = false,
    TextInputType? type,
    TextInputAction? action,
    ValueChanged<String>? onDone,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: TextField(
      controller: c,
      obscureText: secret,
      keyboardType: type,
      textInputAction: action,
      onSubmitted: onDone,
      autocorrect: false,
      enableSuggestions: !secret,
      decoration: InputDecoration(
        labelText: label,
        filled: true,
        fillColor: Colors.white,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(18),
          borderSide: BorderSide.none,
        ),
      ),
    ),
  );

  Widget _messages() {
    final err = localError ?? s.error;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (err != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Text(
              err,
              style: body(14, color: const Color(0xFFD33F3F), bold: true),
            ),
          ),
        if (s.notice != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Text(
              s.notice!,
              style: body(14, color: const Color(0xFF1D6B4B), bold: true),
            ),
          ),
      ],
    );
  }

  Widget _primary(String label, VoidCallback onTap) => s.busy
      ? const Padding(
          padding: EdgeInsets.all(8),
          child: Center(child: CircularProgressIndicator()),
        )
      : SizedBox(
          width: double.infinity,
          child: PButton(label, onPressed: onTap),
        );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: s,
    builder: (context, _) => Scaffold(
      backgroundColor: const Color(0xFFFFF1F6),
      appBar: mode == _Mode.home
          ? null
          : AppBar(
              backgroundColor: Colors.transparent,
              leading: IconButton(
                icon: const Icon(Icons.arrow_back),
                tooltip: '처음으로',
                onPressed: () =>
                    go(mode == _Mode.forgot ? _Mode.login : _Mode.home),
              ),
            ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: switch (mode) {
                _Mode.home => _home(),
                _Mode.login => _login(),
                _Mode.signup => _signup(),
                _Mode.forgot => _forgot(),
              },
            ),
          ),
        ),
      ),
    ),
  );

  Widget _home() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Center(child: Text('집으로', style: heading(48))),
      const SizedBox(height: 6),
      Center(child: Text('엄마·아빠와 아이를 이어 주는 앱', style: body(15))),
      const SizedBox(height: 32),
      _bigCard('로그인하기', '이미 가입했어요', Icons.login, sky, () => go(_Mode.login)),
      const SizedBox(height: 18),
      _bigCard(
        '가입하기',
        '처음 써요',
        Icons.person_add_alt_1,
        butter,
        () => go(_Mode.signup),
      ),
    ],
  );

  Widget _bigCard(
    String title,
    String sub,
    IconData icon,
    Color color,
    VoidCallback onTap,
  ) => Semantics(
    button: true,
    label: title,
    child: GestureDetector(
      onTap: onTap,
      child: PCard(
        color: color,
        padding: 26,
        child: Row(
          children: [
            Container(
              width: 64,
              height: 64,
              decoration: const BoxDecoration(
                color: Colors.white,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, size: 32, color: ink),
            ),
            const SizedBox(width: 20),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: heading(28)),
                  Text(sub, style: body(14)),
                ],
              ),
            ),
            const Icon(Icons.chevron_right, size: 30),
          ],
        ),
      ),
    ),
  );

  Widget _login() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text('로그인', style: heading(34)),
      const SizedBox(height: 18),
      _field(
        email,
        '이메일(아이디)',
        type: TextInputType.emailAddress,
        action: TextInputAction.next,
      ),
      _field(
        pw,
        '비밀번호',
        secret: true,
        action: TextInputAction.done,
        onDone: (_) => _doLogin(),
      ),
      _messages(),
      _primary('로그인', _doLogin),
      const SizedBox(height: 18),
      Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          TextButton(onPressed: _findId, child: const Text('아이디 찾기')),
          Text('|', style: body(14, color: const Color(0x6633284A))),
          TextButton(
            onPressed: () => go(_Mode.forgot),
            child: const Text('비밀번호 찾기'),
          ),
        ],
      ),
      Center(
        child: TextButton(
          onPressed: () => go(_Mode.signup),
          child: const Text('아직 계정이 없어요 · 가입하기'),
        ),
      ),
    ],
  );

  void _doLogin() =>
      _submit(_check(), () => s.signIn(email.text.trim(), pw.text));

  void _findId() => showDialog<void>(
    context: context,
    builder: (_) => AlertDialog(
      title: const Text('아이디 찾기'),
      content: const Text(
        '아이디는 가입할 때 쓴 이메일 주소예요.\n\n기억이 나지 않으면 메일함에서 "집으로" 가입 안내 메일을 찾아보세요. 보낸 사람 주소가 아이디예요.',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('확인'),
        ),
      ],
    ),
  );

  Widget _signup() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text('가입하기', style: heading(34)),
      const SizedBox(height: 18),
      _field(
        email,
        '이메일 주소',
        type: TextInputType.emailAddress,
        action: TextInputAction.next,
      ),
      _field(pw, '비밀번호 (6자 이상)', secret: true, action: TextInputAction.next),
      _field(
        pw2,
        '비밀번호 다시 입력',
        secret: true,
        action: TextInputAction.done,
        onDone: (_) => _doSignup(),
      ),
      _messages(),
      _primary('가입하기', _doSignup),
      const SizedBox(height: 12),
      Center(
        child: TextButton(
          onPressed: () => go(_Mode.login),
          child: const Text('이미 계정이 있어요 · 로그인'),
        ),
      ),
    ],
  );

  void _doSignup() => _submit(
    _check(confirm: true),
    () => s.signUp(email.text.trim(), pw.text),
  );

  Widget _forgot() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text('비밀번호 찾기', style: heading(34)),
      const SizedBox(height: 8),
      Text(
        codeSent
            ? '메일을 보냈어요. 이 폰에서 메일의 "Reset Password" 링크를 누르면 앱이 열리고 새 비밀번호를 정할 수 있어요.\n(메일에 6자리 코드가 있다면 아래에 입력해도 돼요.)'
            : '가입한 이메일로 비밀번호 재설정 메일을 보내 드려요.',
        style: body(15),
      ),
      const SizedBox(height: 18),
      _field(
        email,
        '이메일(아이디)',
        type: TextInputType.emailAddress,
        action: codeSent ? TextInputAction.next : TextInputAction.done,
        onDone: (_) => codeSent ? null : _sendCode(),
      ),
      if (codeSent) ...[
        _field(
          code,
          '인증 코드 (메일에 있을 때만)',
          type: TextInputType.number,
          action: TextInputAction.next,
        ),
        _field(
          pw,
          '새 비밀번호 (6자 이상)',
          secret: true,
          action: TextInputAction.next,
        ),
        _field(pw2, '새 비밀번호 다시 입력', secret: true, action: TextInputAction.done),
      ],
      _messages(),
      if (!codeSent)
        _primary('재설정 메일 보내기', _sendCode)
      else ...[
        _primary('비밀번호 바꾸기', _doReset),
        TextButton(onPressed: _sendCode, child: const Text('메일 다시 보내기')),
      ],
    ],
  );

  Future<void> _sendCode() async {
    setState(() => localError = _check(needPw: false));
    if (localError != null) return;
    final ok = await s.sendResetCode(email.text.trim());
    if (!mounted) return;
    if (ok) {
      s.notice = '재설정 메일을 보냈어요. 메일함(스팸함도)을 확인해 주세요.';
      setState(() => codeSent = true);
    }
  }

  void _doReset() {
    final err = code.text.trim().length < 6
        ? '메일로 받은 인증 코드를 입력해 주세요'
        : _check(needEmail: true, confirm: true);
    _submit(
      err,
      () => s.resetWithCode(email.text.trim(), code.text.trim(), pw.text),
    );
  }
}

/// 부모는 가족을 만들고, 아이(또는 다른 부모)는 초대코드로 합류한다.
class FamilyPage extends StatefulWidget {
  const FamilyPage({super.key, required this.state});
  final AppState state;
  @override
  State<FamilyPage> createState() => _FamilyPageState();
}

class _FamilyPageState extends State<FamilyPage> {
  final name = TextEditingController(), code = TextEditingController();
  String role = 'parent';
  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    return Scaffold(
      appBar: AppBar(
        title: const Text('가족 연결'),
        actions: [TextButton(onPressed: s.signOut, child: const Text('로그아웃'))],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: ListView(
            shrinkWrap: true,
            padding: const EdgeInsets.all(24),
            children: [
              SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'parent', label: Text('부모')),
                  ButtonSegment(value: 'child', label: Text('아이')),
                ],
                selected: {role},
                onSelectionChanged: (v) => setState(() => role = v.first),
              ),
              TextField(
                controller: name,
                decoration: const InputDecoration(
                  labelText: '표시 이름 (예: 엄마, 하준)',
                ),
              ),
              if (role == 'parent') ...[
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: () => s.createFamily(name.text.trim()),
                  child: const Text('새 가족 만들기'),
                ),
                const Divider(height: 32),
                const Text('이미 가족이 있다면 초대코드로 합류'),
              ],
              TextField(
                controller: code,
                textCapitalization: TextCapitalization.characters,
                decoration: const InputDecoration(labelText: '초대코드'),
              ),
              if (s.error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    s.error!,
                    style: const TextStyle(color: Colors.red),
                  ),
                ),
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: () =>
                    s.joinFamily(code.text.trim(), name.text.trim(), role),
                child: const Text('초대코드로 합류'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 메일의 재설정 링크로 앱이 열렸을 때 새 비밀번호를 정하는 화면.
class NewPasswordPage extends StatefulWidget {
  const NewPasswordPage({super.key, required this.state});
  final AppState state;
  @override
  State<NewPasswordPage> createState() => _NewPasswordPageState();
}

class _NewPasswordPageState extends State<NewPasswordPage> {
  final pw = TextEditingController(), pw2 = TextEditingController();
  String? err;
  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    return Scaffold(
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: ListView(
            shrinkWrap: true,
            padding: const EdgeInsets.all(24),
            children: [
              Text('새 비밀번호', style: heading(34)),
              const SizedBox(height: 8),
              Text('앞으로 사용할 새 비밀번호를 입력해 주세요.', style: body(15)),
              const SizedBox(height: 18),
              TextField(
                controller: pw,
                obscureText: true,
                decoration: const InputDecoration(labelText: '새 비밀번호 (6자 이상)'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: pw2,
                obscureText: true,
                decoration: const InputDecoration(labelText: '새 비밀번호 다시 입력'),
              ),
              const SizedBox(height: 12),
              if (err != null || s.error != null)
                Text(
                  err ?? s.error!,
                  style: const TextStyle(color: Colors.red),
                ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: s.busy
                    ? null
                    : () {
                        if (pw.text.length < 6) {
                          setState(() => err = '비밀번호는 6자 이상이어야 해요');
                        } else if (pw.text != pw2.text) {
                          setState(() => err = '비밀번호가 서로 달라요');
                        } else {
                          setState(() => err = null);
                          s.saveNewPassword(pw.text);
                        }
                      },
                child: const Text('비밀번호 바꾸기'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
