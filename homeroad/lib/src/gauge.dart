import 'dart:math';

import 'package:flutter/material.dart';

import 'theme.dart';

Widget _marker(double size, IconData icon) => Container(
  width: size,
  height: size,
  decoration: BoxDecoration(
    color: coinYellow,
    shape: BoxShape.circle,
    border: Border.all(color: Colors.white, width: 3),
    boxShadow: const [
      BoxShadow(color: Color(0x2633284A), offset: Offset(0, 3)),
    ],
  ),
  child: Icon(icon, size: size * .5, color: ink),
);

/// 태블릿용 반원 게이지(왼쪽=회사, 오른쪽=집). [progress] 0~1.
class SemiGauge extends StatelessWidget {
  const SemiGauge({
    super.key,
    required this.progress,
    required this.child,
    this.width = 250,
  });
  final double progress;
  final Widget child; // 가운데 아래에 놓일 글자
  final double width;

  @override
  Widget build(BuildContext context) {
    final r = width / 2 - 24;
    final center = Offset(width / 2, width / 2 - 10);
    final a = pi + pi * progress;
    final pos = center + Offset(cos(a) * r, sin(a) * r);
    return Semantics(
      label: '집까지 ${(100 - progress * 100).round()}퍼센트 남았어요',
      child: SizedBox(
        width: width,
        height: width / 2 + 20,
        child: Stack(
          children: [
            CustomPaint(
              size: Size(width, width / 2 + 20),
              painter: _Arc(progress, r, center),
            ),
            Positioned(
              left: pos.dx - 20,
              top: pos.dy - 20,
              child: _marker(40, Icons.directions_car),
            ),
            Positioned(
              left: center.dx + r - 11,
              top: center.dy + 6,
              child: const Icon(Icons.home_rounded, size: 22, color: ink),
            ),
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: Center(child: child),
            ),
          ],
        ),
      ),
    );
  }
}

class _Arc extends CustomPainter {
  _Arc(this.p, this.r, this.c);
  final double p, r;
  final Offset c;
  @override
  void paint(Canvas canvas, Size size) {
    final rect = Rect.fromCircle(center: c, radius: r);
    Paint line(Color col) => Paint()
      ..color = col
      ..style = PaintingStyle.stroke
      ..strokeWidth = 22
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(rect, pi, pi, false, line(Colors.white));
    if (p > 0)
      canvas.drawArc(rect, pi, pi * p, false, line(const Color(0xFF7FB6F0)));
  }

  @override
  bool shouldRepaint(_Arc o) => o.p != p || o.r != r || o.c != c;
}

/// 폰용 가로 막대 게이지(회사 → 집).
class BarGauge extends StatelessWidget {
  const BarGauge({super.key, required this.progress});
  final double progress;
  @override
  Widget build(BuildContext context) => Semantics(
    label: '집까지 ${(100 - progress * 100).round()}퍼센트 남았어요',
    child: LayoutBuilder(
      builder: (context, c) {
        const edge = 46.0;
        final track = c.maxWidth - edge * 2;
        Widget end(IconData i) => Container(
          width: 36,
          height: 36,
          decoration: const BoxDecoration(
            color: Colors.white,
            shape: BoxShape.circle,
          ),
          child: Icon(i, size: 20, color: ink),
        );
        return SizedBox(
          height: 44,
          child: Stack(
            children: [
              Positioned(left: 0, top: 0, child: end(Icons.business)),
              Positioned(right: 0, top: 0, child: end(Icons.home_rounded)),
              Positioned(
                left: edge,
                top: 10,
                child: Container(
                  width: track,
                  height: 16,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
              ),
              Positioned(
                left: edge,
                top: 10,
                child: Container(
                  width: max(16.0, track * progress),
                  height: 16,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(99),
                    gradient: const LinearGradient(
                      colors: [Color(0xFF7FD4B5), Color(0xFF7FB6F0)],
                    ),
                  ),
                ),
              ),
              Positioned(
                left: edge + track * progress - 18,
                top: -2,
                child: _marker(40, Icons.directions_car),
              ),
            ],
          ),
        );
      },
    ),
  );
}
