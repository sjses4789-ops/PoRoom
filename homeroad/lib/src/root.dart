import 'package:flutter/material.dart';

import 'app_state.dart';
import 'call_ui.dart';
import 'dashboard.dart';
import 'onboarding.dart';
import 'parent_page.dart';

/// 로그인 단계에 따라 화면을 고른다.
class Root extends StatelessWidget {
  const Root({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) => CallOverlay(
    state: state,
    child: ListenableBuilder(
      listenable: state,
      builder: (context, _) => switch (state.stage) {
        Stage.loading => const Scaffold(
          body: Center(child: CircularProgressIndicator()),
        ),
        Stage.signedOut => AuthPage(state: state),
        Stage.recovery => NewPasswordPage(state: state),
        Stage.needFamily => FamilyPage(state: state),
        Stage.ready =>
          state.isParent ? ParentPage(state: state) : Dashboard(state: state),
      },
    ),
  );
}
