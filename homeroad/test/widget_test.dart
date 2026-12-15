import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:homeroad/main.dart';

Future<void> _open(WidgetTester t, Size size) async {
  t.view.physicalSize = size;
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(const HomeRoadApp());
  await t.pump();
}

void main() {
  testWidgets('태블릿: 귀가·메시지·일정·준비물·미션 카드가 모두 보인다', (t) async {
    await _open(t, const Size(1100, 800));
    expect(find.textContaining('집으로 오는 중'), findsOneWidget);
    expect(find.textContaining('엄마 메시지'), findsOneWidget);
    expect(find.text('오늘 일정'), findsOneWidget);
    expect(find.text('준비물'), findsOneWidget);
    expect(find.textContaining('엄마 미션'), findsOneWidget);
    expect(find.textContaining('가야 해!'), findsOneWidget);
    expect(find.textContaining('월 용돈'), findsOneWidget);
    expect(find.byIcon(Icons.settings_outlined), findsOneWidget);
    expect(tester(t), isNull);
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('폰: 탭을 눌러 미션을 완료하면 용돈 문구가 바뀐다', (t) async {
    await _open(t, const Size(390, 860));
    expect(find.textContaining('집으로 오는 중'), findsOneWidget);
    await t.tap(find.text('미션'));
    await t.pump();
    expect(find.text('빨래 개기'), findsOneWidget);
    await t.tap(find.text('완료').first);
    await t.pump();
    expect(find.text('지급 완료'), findsOneWidget);
    await t.tap(find.text('준비물'));
    await t.pump();
    expect(find.text('영어 교재'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
}

Object? tester(WidgetTester t) => t.takeException();
