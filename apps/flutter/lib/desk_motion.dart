import 'package:flutter/material.dart';

import 'theme.dart';

/// Same rise used by the requester dashboard: 700ms ease, optional stagger.
class DeskFadeUp extends StatefulWidget {
  const DeskFadeUp({super.key, required this.child, this.delay = Duration.zero, this.dy = 8});

  final Widget child;
  final Duration delay;
  final double dy;

  @override
  State<DeskFadeUp> createState() => _DeskFadeUpState();
}

class _DeskFadeUpState extends State<DeskFadeUp> with SingleTickerProviderStateMixin {
  late final AnimationController ctrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 220));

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
        final t = Curves.easeOutCubic.transform(ctrl.value);
        return Opacity(
          opacity: t,
          child: Transform.translate(offset: Offset(0, widget.dy * (1 - t)), child: child),
        );
      },
      child: widget.child,
    );
  }
}

/// Hover glow used on the home, location, and visit-choice cards.
class DeskGlow extends StatefulWidget {
  const DeskGlow({super.key, required this.builder, this.onTap, this.paintGlow = true});

  final Widget Function(bool over) builder;
  final VoidCallback? onTap;

  /// Teal hover bloom. Highlighted cards paint their own colored rim, so they turn this off.
  final bool paintGlow;

  @override
  State<DeskGlow> createState() => _DeskGlowState();
}

class _DeskGlowState extends State<DeskGlow> with SingleTickerProviderStateMixin {
  var over = false;
  late final AnimationController pulse = AnimationController(vsync: this, duration: const Duration(milliseconds: 900));

  @override
  void dispose() {
    pulse.dispose();
    super.dispose();
  }

  void _enter() {
    setState(() => over = true);
    pulse.repeat(reverse: true);
  }

  void _leave() {
    setState(() => over = false);
    pulse.stop();
    pulse.value = 0;
  }

  @override
  Widget build(BuildContext context) {
    return MouseRegion(
      onEnter: (_) => _enter(),
      onExit: (_) => _leave(),
      child: AnimatedBuilder(
        animation: pulse,
        builder: (context, child) {
          final glow = over ? 0.45 + pulse.value * 0.55 : 0.0;
          return AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            curve: Curves.easeOutCubic,
            transform: Matrix4.translationValues(0, over ? -4 : 0, 0),
            decoration: widget.paintGlow
                ? BoxDecoration(
                    borderRadius: BorderRadius.circular(22),
                    boxShadow: [
                      BoxShadow(
                        color: teal.withValues(alpha: 0.28 * glow),
                        blurRadius: 12 + 22 * glow,
                        spreadRadius: glow,
                      ),
                    ],
                  )
                : null,
            child: child,
          );
        },
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: widget.onTap,
            borderRadius: BorderRadius.circular(20),
            splashColor: const Color(0x332CC4D4),
            child: widget.builder(over),
          ),
        ),
      ),
    );
  }
}

/// Teal action button. It lifts on hover and presses in, the same idea as a dashboard card.
class DeskAction extends StatefulWidget {
  const DeskAction({super.key, required this.onPressed, required this.child, this.expand = false, this.color});

  final VoidCallback? onPressed;
  final Widget child;
  final bool expand;
  final Color? color;

  @override
  State<DeskAction> createState() => _DeskActionState();
}

class _DeskActionState extends State<DeskAction> {
  var over = false;
  var down = false;

  @override
  Widget build(BuildContext context) {
    return MouseRegion(
      onEnter: (_) => setState(() => over = true),
      onExit: (_) => setState(() {
        over = false;
        down = false;
      }),
      child: Listener(
        onPointerDown: (_) => setState(() => down = true),
        onPointerUp: (_) => setState(() => down = false),
        onPointerCancel: (_) => setState(() => down = false),
        child: AnimatedSlide(
          offset: over && !down ? const Offset(0, -0.08) : Offset.zero,
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOutCubic,
          child: AnimatedScale(
            scale: down ? 0.96 : 1,
            duration: const Duration(milliseconds: 120),
            curve: Curves.easeOutCubic,
            child: SizedBox(
              width: widget.expand ? double.infinity : null,
              child: FilledButton(
                onPressed: widget.onPressed,
                style: widget.color == null ? null : FilledButton.styleFrom(backgroundColor: widget.color, foregroundColor: Colors.white),
                child: widget.child,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Small stars that appear around an icon while the card is hovered.
class HoverSparkles extends StatelessWidget {
  const HoverSparkles({super.key, required this.show, required this.child});

  final bool show;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Stack(
      clipBehavior: Clip.none,
      alignment: Alignment.center,
      children: [
        child,
        Positioned(top: -8, right: -10, child: _Spark(show: show, delay: Duration.zero)),
        Positioned(bottom: -6, left: -8, child: _Spark(show: show, delay: const Duration(milliseconds: 90))),
        Positioned(top: 4, left: -12, child: _Spark(show: show, delay: const Duration(milliseconds: 160), size: 8)),
      ],
    );
  }
}

class _Spark extends StatelessWidget {
  const _Spark({required this.show, required this.delay, this.size = 10});

  final bool show;
  final Duration delay;
  final double size;

  @override
  Widget build(BuildContext context) {
    return AnimatedOpacity(
      opacity: show ? 1 : 0,
      duration: Duration(milliseconds: 180 + delay.inMilliseconds),
      curve: Curves.easeOutCubic,
      child: AnimatedScale(
        scale: show ? 1 : 0.4,
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOutBack,
        child: Icon(Icons.auto_awesome, size: size, color: const Color(0xFF7DDEE6)),
      ),
    );
  }
}

/// Small lift on hover, the same motion as the requester cards.
class DeskHover extends StatefulWidget {
  const DeskHover({super.key, required this.child});
  final Widget child;

  @override
  State<DeskHover> createState() => _DeskHoverState();
}

class _DeskHoverState extends State<DeskHover> {
  var over = false;

  @override
  Widget build(BuildContext context) {
    return MouseRegion(
      onEnter: (_) => setState(() => over = true),
      onExit: (_) => setState(() => over = false),
      child: AnimatedSlide(
        offset: over ? const Offset(0, -0.03) : Offset.zero,
        duration: const Duration(milliseconds: 180),
        curve: Curves.easeOutCubic,
        child: widget.child,
      ),
    );
  }
}
