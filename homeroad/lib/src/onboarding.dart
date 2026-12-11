import 'package:flutter/material.dart';

import 'app_state.dart';

class AuthPage extends StatefulWidget {
  const AuthPage({super.key, required this.state});
  final AppState state;
  @override
  State<AuthPage> createState() => _AuthPageState();
}

class _AuthPageState extends State<AuthPage> {
  final email = TextEditingController(), pw = TextEditingController();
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
              Text('집으로', style: Theme.of(context).textTheme.headlineLarge),
              const SizedBox(height: 24),
              TextField(
                controller: email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: '이메일'),
              ),
              TextField(
                controller: pw,
                obscureText: true,
                decoration: const InputDecoration(labelText: '비밀번호(6자 이상)'),
              ),
              if (s.error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    s.error!,
                    style: const TextStyle(color: Colors.red),
                  ),
                ),
              if (s.notice != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    s.notice!,
                    style: const TextStyle(color: Colors.green),
                  ),
                ),
              const SizedBox(height: 16),
              if (s.busy)
                const Center(child: CircularProgressIndicator())
              else ...[
                FilledButton(
                  onPressed: () => s.signIn(email.text.trim(), pw.text),
                  child: const Text('로그인'),
                ),
                TextButton(
                  onPressed: () => s.signUp(email.text.trim(), pw.text),
                  child: const Text('새로 가입'),
                ),
              ],
            ],
          ),
        ),
      ),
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
