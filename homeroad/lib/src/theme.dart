import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

const ink = Color(0xFF33284A);
const accent = Color(0xFF7A4FD0);
const accentDark = Color(0xFF4F2E96);
const peach = Color(0xFFFFE3D6);
const mint = Color(0xFFD9F3E6);
const sky = Color(0xFFE4F0FF);
const lavender = Color(0xFFEDE5FD);
const butter = Color(0xFFFFF0B8);
const sticky = Color(0xFFFFF3A6);
const coinYellow = Color(0xFFFFD76A);

/// 제목용 둥근 글꼴(Jua).
TextStyle heading(double size, {Color color = ink}) =>
    TextStyle(fontFamily: 'Jua', fontSize: size, color: color, height: 1.15);

TextStyle body(double size, {Color color = ink, bool bold = false}) =>
    TextStyle(
      fontSize: size,
      color: color,
      height: 1.4,
      fontWeight: bold ? FontWeight.w700 : FontWeight.w400,
    );

/// 둥근 파스텔 카드(아래 두툼한 그림자).
class PCard extends StatelessWidget {
  const PCard({
    super.key,
    required this.color,
    required this.child,
    this.padding = 20,
    this.radius = 28,
  });
  final Color color;
  final Widget child;
  final double padding, radius;
  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.all(padding),
    decoration: BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(radius),
      boxShadow: const [
        BoxShadow(color: Color(0x1F33284A), offset: Offset(0, 7)),
      ],
    ),
    child: child,
  );
}

class Pill extends StatelessWidget {
  const Pill(
    this.text, {
    super.key,
    this.bg = butter,
    this.fg = ink,
    this.size = 13,
  });
  final String text;
  final Color bg, fg;
  final double size;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
    decoration: BoxDecoration(
      color: bg,
      borderRadius: BorderRadius.circular(99),
    ),
    child: Text(text, style: body(size, color: fg, bold: true)),
  );
}

/// 체크 가능한 알약형 한 줄.
class CheckRow extends StatelessWidget {
  const CheckRow({
    super.key,
    required this.done,
    required this.label,
    this.onTap,
    this.bg = const Color(0xB8FFFFFF),
    this.size = 15,
  });
  final bool done;
  final String label;
  final VoidCallback? onTap;
  final Color bg;
  final double size;
  @override
  Widget build(BuildContext context) => Material(
    color: bg,
    borderRadius: BorderRadius.circular(99),
    child: InkWell(
      borderRadius: BorderRadius.circular(99),
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 44),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          child: Row(
            children: [
              Container(
                width: 22,
                height: 22,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: done ? accent : null,
                  border: done ? null : Border.all(color: ink, width: 2.5),
                ),
                child: done
                    ? const Icon(Icons.check, size: 14, color: Colors.white)
                    : null,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  label,
                  style: body(size).copyWith(
                    decoration: done ? TextDecoration.lineThrough : null,
                    color: done ? const Color(0x9933284A) : ink,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

class PButton extends StatelessWidget {
  const PButton(this.label, {super.key, this.onPressed});
  final String label;
  final VoidCallback? onPressed;
  @override
  Widget build(BuildContext context) => GestureDetector(
    onTap: onPressed,
    child: Container(
      constraints: const BoxConstraints(minHeight: 44, minWidth: 64),
      alignment: Alignment.center,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      decoration: BoxDecoration(
        color: onPressed == null ? const Color(0xFFCFEFE0) : accent,
        borderRadius: BorderRadius.circular(99),
        boxShadow: onPressed == null
            ? null
            : const [BoxShadow(color: accentDark, offset: Offset(0, 4))],
      ),
      child: Text(
        label,
        style: body(
          15,
          color: onPressed == null ? const Color(0xFF1D6B4B) : Colors.white,
          bold: true,
        ),
      ),
    ),
  );
}

/// 화면 테마(밝게/어둡게). 선택은 기기에 저장된다.
final ValueNotifier<ThemeMode> themeMode = ValueNotifier(ThemeMode.light);

Future<void> loadThemeMode() async {
  try {
    final p = await SharedPreferences.getInstance();
    themeMode.value = (p.getBool('dark') ?? false)
        ? ThemeMode.dark
        : ThemeMode.light;
  } catch (_) {}
}

Future<void> setDarkMode(bool dark) async {
  themeMode.value = dark ? ThemeMode.dark : ThemeMode.light;
  try {
    final p = await SharedPreferences.getInstance();
    await p.setBool('dark', dark);
  } catch (_) {}
}

bool isDark(BuildContext c) => Theme.of(c).brightness == Brightness.dark;

/// 카드 밖(배경 위)에 놓이는 글자색.
Color onBg(BuildContext c) => isDark(c) ? const Color(0xFFF2EEFF) : ink;
