import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:homeroad/src/app_state.dart';
import 'package:homeroad/src/onboarding.dart';

Future<AppState> _open(WidgetTester t) async {
  t.view.physicalSize = const Size(390, 860);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  final s = AppState(); // 서버 없는 상태 — 화면 동작만 확인
  addTearDown(s.dispose);
  await t.pumpWidget(MaterialApp(home: AuthPage(state: s)));
  return s;
}

void main() {
  testWidgets('첫 화면: 로그인하기·가입하기 카드 두 개', (t) async {
    await _open(t);
    expect(find.text('로그인하기'), findsOneWidget);
    expect(find.text('가입하기'), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
  });

  testWidgets('가입: 이메일·비밀번호·비밀번호 확인 칸, 다르면 안내', (t) async {
    await _open(t);
    await t.tap(find.text('가입하기'));
    await t.pumpAndSettle();
    expect(find.byType(TextField), findsNWidgets(3));
    expect(find.text('비밀번호 다시 입력'), findsOneWidget);
    await t.enterText(find.byType(TextField).at(0), 'a@b.com');
    await t.enterText(find.byType(TextField).at(1), '123456');
    await t.enterText(find.byType(TextField).at(2), '654321');
    await t.tap(find.widgetWithText(GestureDetector, '가입하기').last);
    await t.pump();
    expect(find.textContaining('서로 달라요'), findsOneWidget);
  });

  testWidgets('로그인: 아이디 찾기·비밀번호 찾기 메뉴가 하단에 있다', (t) async {
    await _open(t);
    await t.tap(find.text('로그인하기'));
    await t.pumpAndSettle();
    expect(find.byType(TextField), findsNWidgets(2));
    expect(find.text('아이디 찾기'), findsOneWidget);
    expect(find.text('비밀번호 찾기'), findsOneWidget);
    await t.tap(find.text('비밀번호 찾기'));
    await t.pumpAndSettle();
    expect(find.text('재설정 메일 보내기'), findsOneWidget);
  });
}
