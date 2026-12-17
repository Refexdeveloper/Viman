import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/material.dart';

/// Look and motion for the visitor registration screen.
/// Only visuals live here. The form logic stays in visitor_app.dart.

const auroraInk = Color(0xFF052227);
const auroraTeal = Color(0xFF0E7C80);
const auroraMint = Color(0xFF5EE0CF);
const auroraSoftText = Color(0xFF4F6B70);
const pastelBase = Color(0xFFE9F9FD);
const pastelText = Color(0xFF0B2A2E);

/// Light Refex wash with drifting teal, green and coral glows and a faint dot grid.
class AuroraBackground extends StatefulWidget {
  const AuroraBackground({super.key, required this.child});
  final Widget child;

  @override
  State<AuroraBackground> createState() => _AuroraBackgroundState();
}

class _AuroraBackgroundState extends State<AuroraBackground> with SingleTickerProviderStateMixin {
  late final AnimationController ctrl = AnimationController(vsync: this, duration: const Duration(seconds: 18))..repeat();

  @override
  void dispose() {
    ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        Positioned.fill(
          child: RepaintBoundary(
            child: AnimatedBuilder(
              animation: ctrl,
              builder: (context, _) => CustomPaint(painter: _AuroraPainter(ctrl.value)),
            ),
          ),
        ),
        const Positioned.fill(child: RepaintBoundary(child: CustomPaint(painter: _DotsPainter()))),
        Positioned.fill(child: widget.child),
      ],
    );
  }
}

class _AuroraPainter extends CustomPainter {
  const _AuroraPainter(this.t);
  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = pastelBase);
    final big = math.max(size.width, size.height);

    void glow(Offset base, double radius, Color color, double phase, double amp) {
      final a = (t + phase) * 2 * math.pi;
      final center = base + Offset(math.sin(a) * amp, math.cos(a * 1.3) * amp * 0.7);
      final rect = Rect.fromCircle(center: center, radius: radius);
      final paint = Paint()
        ..shader = RadialGradient(colors: [color, color.withValues(alpha: 0)]).createShader(rect);
      canvas.drawCircle(center, radius, paint);
    }

    glow(Offset(size.width * 0.05, size.height * 0.02), big * 0.42, const Color(0xFF8FD4E4).withValues(alpha: 0.7), 0.0, 70);
    glow(Offset(size.width * 1.0, size.height * 0.45), big * 0.38, const Color(0xFFC6E7A4).withValues(alpha: 0.55), 0.33, 60);
    glow(Offset(size.width * 0.45, size.height * 1.08), big * 0.32, const Color(0xFFF7C2B8).withValues(alpha: 0.4), 0.66, 55);
  }

  @override
  bool shouldRepaint(_AuroraPainter old) => old.t != t;
}

class _DotsPainter extends CustomPainter {
  const _DotsPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = const Color(0x1A0E7C80);
    const gap = 26.0;
    for (var y = gap / 2; y < size.height; y += gap) {
      for (var x = gap / 2; x < size.width; x += gap) {
        canvas.drawCircle(Offset(x, y), 1, paint);
      }
    }
  }

  @override
  bool shouldRepaint(_DotsPainter old) => false;
}

/// A card or block that slides up and fades in, with an optional delay for a staggered entrance.
class RegRise extends StatefulWidget {
  const RegRise({super.key, required this.child, this.delay = Duration.zero});
  final Widget child;
  final Duration delay;

  @override
  State<RegRise> createState() => _RegRiseState();
}

class _RegRiseState extends State<RegRise> with SingleTickerProviderStateMixin {
  late final AnimationController ctrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 650));

  @override
  void initState() {
    super.initState();
    Future.delayed(widget.delay, () {
      if (mounted) ctrl.forward();
    });
  }

  @override
  void dispose() {
    ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: ctrl,
      builder: (context, child) {
        final v = Curves.easeOutCubic.transform(ctrl.value);
        return Opacity(opacity: v, child: Transform.translate(offset: Offset(0, 28 * (1 - v)), child: child));
      },
      child: widget.child,
    );
  }
}

/// Welcome line and the progress bar shown above the form.
class RegHero extends StatelessWidget {
  const RegHero({super.key, required this.title, required this.subtitle, required this.progress});
  final String title;
  final String subtitle;
  final double progress;

  @override
  Widget build(BuildContext context) {
    final percent = (progress * 100).round();
    return LayoutBuilder(
      builder: (context, constraints) {
        final narrow = constraints.maxWidth < 700;
        final heading = Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: TextStyle(fontSize: narrow ? 26 : 36, height: 1.15, fontWeight: FontWeight.w700, color: pastelText, letterSpacing: -0.5),
            ),
            const SizedBox(height: 8),
            Text(subtitle, style: const TextStyle(fontSize: 15, color: auroraSoftText)),
          ],
        );
        final meter = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Expanded(child: Text('Progress', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: auroraSoftText))),
                Text('$percent%', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: pastelText)),
              ],
            ),
            const SizedBox(height: 8),
            ClipRRect(
              borderRadius: BorderRadius.circular(99),
              child: Container(
                height: 10,
                color: const Color(0x1F0E7C80),
                alignment: Alignment.centerLeft,
                child: TweenAnimationBuilder<double>(
                  tween: Tween<double>(end: progress.clamp(0.0, 1.0)),
                  duration: const Duration(milliseconds: 600),
                  curve: Curves.easeOutCubic,
                  builder: (context, value, _) => FractionallySizedBox(
                    widthFactor: value,
                    heightFactor: 1,
                    child: const DecoratedBox(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.all(Radius.circular(99)),
                        gradient: LinearGradient(colors: [auroraTeal, auroraMint]),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        );
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (narrow) ...[
              heading,
              const SizedBox(height: 16),
              meter,
            ] else
              Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(child: heading),
                  const SizedBox(width: 24),
                  SizedBox(width: 300, child: meter),
                ],
              ),
          ],
        );
      },
    );
  }
}

/// Green tick that pops in at the end of a field once it is filled in correctly.
class ValidTick extends StatelessWidget {
  const ValidTick({super.key});

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: const Duration(milliseconds: 420),
      curve: Curves.elasticOut,
      builder: (context, v, child) => Transform.scale(scale: v, child: child),
      child: const Icon(Icons.check_circle, color: auroraTeal, semanticLabel: 'Filled in'),
    );
  }
}

/// Round photo: a pulsing empty circle before the photo, a spinning coloured ring after.
class PhotoAvatar extends StatefulWidget {
  const PhotoAvatar({super.key, required this.bytes, this.size = 120});
  final Uint8List? bytes;
  final double size;

  @override
  State<PhotoAvatar> createState() => _PhotoAvatarState();
}

class _PhotoAvatarState extends State<PhotoAvatar> with SingleTickerProviderStateMixin {
  late final AnimationController ctrl = AnimationController(vsync: this, duration: const Duration(seconds: 2))..repeat();

  @override
  void dispose() {
    ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = widget.size;
    final bytes = widget.bytes;
    if (bytes == null) {
      return AnimatedBuilder(
        animation: ctrl,
        builder: (context, child) {
          final v = ctrl.value;
          return Container(
            width: size,
            height: size,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: const Color(0xFFF1F8F8),
              border: Border.all(color: const Color(0xFF8FBFC2), width: 2),
              boxShadow: [BoxShadow(color: const Color(0xFF14B8A6).withValues(alpha: 0.45 * (1 - v)), spreadRadius: 20 * v)],
            ),
            child: child,
          );
        },
        child: Icon(Icons.person_outline, size: size * 0.38, color: auroraTeal),
      );
    }
    return SizedBox(
      width: size + 10,
      height: size + 10,
      child: Stack(
        alignment: Alignment.center,
        children: [
          RotationTransition(
            turns: ctrl,
            child: Container(
              width: size + 10,
              height: size + 10,
              decoration: const BoxDecoration(
                shape: BoxShape.circle,
                gradient: SweepGradient(colors: [auroraMint, auroraTeal, Color(0xFFF59E0B), auroraMint]),
              ),
            ),
          ),
          TweenAnimationBuilder<double>(
            tween: Tween(begin: 0.6, end: 1),
            duration: const Duration(milliseconds: 450),
            curve: Curves.easeOutBack,
            builder: (context, v, child) => Transform.scale(scale: v, child: child),
            child: Container(
              width: size,
              height: size,
              decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 4)),
              child: ClipOval(child: Image.memory(bytes, fit: BoxFit.cover, width: size, height: size)),
            ),
          ),
        ],
      ),
    );
  }
}

/// The main save button. It shimmers when it can be pressed and turns grey when it can't.
class ShimmerButton extends StatefulWidget {
  const ShimmerButton({super.key, required this.label, required this.icon, required this.onPressed, this.expand = false});
  final String label;
  final IconData icon;
  final VoidCallback? onPressed;
  final bool expand;

  @override
  State<ShimmerButton> createState() => _ShimmerButtonState();
}

class _ShimmerButtonState extends State<ShimmerButton> with SingleTickerProviderStateMixin {
  late final AnimationController ctrl = AnimationController(vsync: this, duration: const Duration(seconds: 3))..repeat();

  @override
  void dispose() {
    ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final enabled = widget.onPressed != null;
    final content = Row(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Icon(widget.icon, size: 20, color: Colors.white),
        const SizedBox(width: 10),
        Text(widget.label, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Colors.white)),
      ],
    );
    return Semantics(
      button: true,
      enabled: enabled,
      child: AnimatedBuilder(
        animation: ctrl,
        builder: (context, child) {
          final shift = ctrl.value * 2 - 1;
          return Container(
            height: 52,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(14),
              color: enabled ? null : const Color(0xFFB9CBCD),
              gradient: enabled
                  ? LinearGradient(
                      begin: Alignment(-1 + shift, 0),
                      end: Alignment(1 + shift, 0),
                      colors: const [auroraTeal, Color(0xFF14A3A0), auroraMint, Color(0xFF14A3A0), auroraTeal],
                      stops: const [0.0, 0.4, 0.5, 0.6, 1.0],
                      tileMode: TileMode.mirror,
                    )
                  : null,
              boxShadow: enabled ? const [BoxShadow(color: Color(0x660E7C80), blurRadius: 18, offset: Offset(0, 8))] : null,
            ),
            child: child,
          );
        },
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: widget.onPressed,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 28),
              child: Center(widthFactor: widget.expand ? null : 1, child: content),
            ),
          ),
        ),
      ),
    );
  }
}
