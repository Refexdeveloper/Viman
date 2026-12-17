import 'dart:math' as math;

import 'package:flutter/material.dart';

const paper = Color(0xFFFFFFFF);
const teal = Color(0xFF0F6B7A);
const tealDeep = Color(0xFF0A4C59);
const refexBlue = Color(0xFF2978B1);
const refexGreen = Color(0xFF7CC144);
const refexCoral = Color(0xFFF4553B);
const ink = Color(0xFF0F172A);
const muted = Color(0xFF64748B);
const line = Color(0xFFE2E8F0);

/// Light Refex wave used behind a page or a greeting section.
class RefexWash extends StatelessWidget {
  const RefexWash({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: Colors.white,
      child: Stack(
        children: [
          const Positioned(top: 0, left: 0, right: 0, height: 460, child: CustomPaint(painter: RefexWavePainter())),
          Positioned.fill(child: child),
        ],
      ),
    );
  }
}

class RefexWavePainter extends CustomPainter {
  const RefexWavePainter();

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    canvas.drawRect(
      rect,
      Paint()
        ..shader = const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFFD4F1FB), Color(0xFFE8F8FD), Color(0x00FFFFFF)],
          stops: [0, 0.55, 1],
        ).createShader(rect),
    );

    void blob(Offset center, double radius, Color color) {
      canvas.drawCircle(
        center,
        radius,
        Paint()..shader = RadialGradient(colors: [color, color.withValues(alpha: 0)]).createShader(Rect.fromCircle(center: center, radius: radius)),
      );
    }

    blob(Offset(size.width * 0.1, 36), 64, const Color(0x88FFFFFF));
    blob(Offset(size.width * 0.78, 24), 88, const Color(0x66B9E6F6));
    blob(Offset(size.width * 0.62, 110), 46, const Color(0x4490D4EE));

    final dot = Paint()..color = const Color(0x332978B1);
    for (var y = 0; y < 5; y++) {
      for (var x = 0; x < 8; x++) {
        canvas.drawCircle(Offset(size.width * 0.58 + x * 10, 26 + y * 10), 1.2, dot);
      }
    }

    void wave(double y, double amp, double length, Color color, double thick) {
      final path = Path()..moveTo(0, y);
      for (var x = 0.0; x <= size.width; x += 4) {
        path.lineTo(x, y + math.sin(x / length) * amp);
      }
      canvas.drawPath(
        path,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = thick
          ..strokeCap = StrokeCap.round
          ..color = color,
      );
    }

    wave(size.height * 0.42, 18, 90, const Color(0x667CC8E8), 8);
    wave(size.height * 0.55, 14, 70, const Color(0xAAFFFFFF), 10);
    wave(size.height * 0.68, 16, 110, const Color(0x5590D0EA), 6);
    wave(size.height * 0.8, 12, 80, const Color(0xDDFFFFFF), 12);
  }

  @override
  bool shouldRepaint(RefexWavePainter oldDelegate) => false;
}

ThemeData vimanTheme() {
  final base = ThemeData(
    useMaterial3: true,
    scaffoldBackgroundColor: paper,
    colorScheme: ColorScheme.fromSeed(seedColor: teal, primary: teal, surface: Colors.white),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      labelStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 0.6, color: muted),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: teal, width: 1.4)),
    ),
  );
  return base.copyWith(
    appBarTheme: const AppBarTheme(backgroundColor: paper, foregroundColor: ink, elevation: 0),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: teal,
        foregroundColor: Colors.white,
        minimumSize: const Size(64, 48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
  );
}

class RefexLogo extends StatelessWidget {
  const RefexLogo({super.key, this.width = 156});
  final double width;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.centerLeft,
      child: Image.asset(
        'assets/refexone-logo.png',
        width: width,
        fit: BoxFit.contain,
        semanticLabel: 'Refex One',
      ),
    );
  }
}

/// A field label with a leading icon, in the same style as the rest of the form.
InputDecoration labeledField(String label, IconData icon, {String? hint}) {
  return InputDecoration(
    labelText: label,
    hintText: hint,
    prefixIcon: Icon(icon, color: muted),
  );
}

/// Icon and label for a button.
Widget iconText(IconData icon, String text) {
  return Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, size: 18),
      const SizedBox(width: 8),
      Text(text),
    ],
  );
}

/// One accent from the inventory-style cards: solid icon, pastel wash, colored rim.
class CardTone {
  const CardTone(this.color, this.soft);
  final Color color;
  final Color soft;

  static const teal = CardTone(Color(0xFF0E9AA8), Color(0xFFE6F7F8));
  static const rose = CardTone(Color(0xFFF43F5E), Color(0xFFFFE4E6));
  static const orange = CardTone(Color(0xFFE09255), Color(0xFFFFF4EA));
  static const cyan = CardTone(Color(0xFF06B6D4), Color(0xFFE0F7FA));
  static const green = CardTone(Color(0xFF10B981), Color(0xFFD1FAE5));
  static const slate = CardTone(Color(0xFF64748B), Color(0xFFF1F5F9));
}

/// White card with a soft colored rim, corner wash, and a thin accent bar.
class HighlightShell extends StatelessWidget {
  const HighlightShell({
    super.key,
    required this.tone,
    required this.child,
    this.hot = false,
    this.padding = const EdgeInsets.fromLTRB(18, 18, 18, 20),
    this.margin = EdgeInsets.zero,
  });

  final CardTone tone;
  final Widget child;
  final bool hot;
  final EdgeInsets padding;
  final EdgeInsets margin;

  @override
  Widget build(BuildContext context) {
    const outer = 20.0;
    return AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      curve: Curves.easeOutCubic,
      width: double.infinity,
      margin: margin,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(outer),
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            tone.color.withValues(alpha: hot ? 0.42 : 0.22),
            tone.color.withValues(alpha: hot ? 0.55 : 0.34),
            tone.color.withValues(alpha: hot ? 0.72 : 0.5),
          ],
        ),
        boxShadow: [
          BoxShadow(
            color: tone.color.withValues(alpha: hot ? 0.32 : 0.18),
            blurRadius: hot ? 26 : 16,
            offset: Offset(0, hot ? 10 : 6),
          ),
        ],
      ),
      padding: const EdgeInsets.all(1.6),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(outer - 1.6),
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(outer - 1.6),
          child: Stack(
            children: [
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: RadialGradient(
                      center: const Alignment(1.05, -1.15),
                      radius: 1.15,
                      colors: [tone.soft, const Color(0x00FFFFFF)],
                      stops: const [0, 0.62],
                    ),
                  ),
                ),
              ),
              Padding(padding: padding, child: child),
              Positioned(
                left: 16,
                right: 16,
                bottom: 0,
                height: 3,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: tone.color,
                    borderRadius: const BorderRadius.vertical(top: Radius.circular(3)),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Soft square behind a section or choice icon.
class SoftIcon extends StatelessWidget {
  const SoftIcon(this.icon, {super.key, this.color = teal, this.size = 44});
  final IconData icon;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(12)),
      child: Icon(icon, color: Colors.white, size: size * 0.5),
    );
  }
}

class DeskCard extends StatelessWidget {
  const DeskCard({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFE6F6F8),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFB7E0E4)),
      ),
      child: child,
    );
  }
}
