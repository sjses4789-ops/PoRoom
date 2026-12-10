import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:homeroad/main.dart';

void main() {
  testWidgets('dashboard shows commute, missions', (t) async {
    await t.pumpWidget(const HomeRoadApp());
    expect(find.textContaining('미션'), findsWidgets);
    expect(find.textContaining('집까지'), findsOneWidget);
    await t.tap(find.text('빨래 개기'));
    await t.pump();
    expect(find.textContaining('용돈 4000원'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
}
