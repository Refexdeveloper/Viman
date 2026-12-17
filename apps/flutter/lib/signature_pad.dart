import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';

/// A box the visitor signs in. Calls back with a PNG data URL, or null when cleared.
class SignaturePad extends StatefulWidget {
  const SignaturePad({super.key, required this.onChanged});
  final ValueChanged<String?> onChanged;

  @override
  State<SignaturePad> createState() => _SignaturePadState();
}

class _SignaturePadState extends State<SignaturePad> {
  final _strokes = <List<Offset>>[];
  var _drawing = false;

  void _start(Offset point) {
    setState(() {
      _drawing = true;
      _strokes.add([point]);
    });
  }

  void _move(Offset point) {
    if (!_drawing || _strokes.isEmpty) return;
    setState(() => _strokes.last.add(point));
  }

  Future<void> _end() async {
    if (!_drawing) return;
    _drawing = false;
    if (_strokes.every((stroke) => stroke.length < 2)) {
      widget.onChanged(null);
      return;
    }
    widget.onChanged(await _png());
  }

  Future<void> _clear() async {
    setState(_strokes.clear);
    widget.onChanged(null);
  }

  Future<String?> _png() async {
    const width = 640.0;
    const height = 220.0;
    final box = context.size;
    if (box == null || box.width < 8 || box.height < 8) return null;
    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder);
    canvas.drawRect(const Rect.fromLTWH(0, 0, width, height), Paint()..color = const Color(0xFFFFFFFF));
    final paint = Paint()
      ..color = const Color(0xFF0F172A)
      ..strokeWidth = 3.2 * (width / box.width)
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..style = PaintingStyle.stroke;
    final scaleX = width / box.width;
    final scaleY = height / box.height;
    for (final stroke in _strokes) {
      if (stroke.length < 2) continue;
      final path = Path()..moveTo(stroke.first.dx * scaleX, stroke.first.dy * scaleY);
      for (final point in stroke.skip(1)) {
        path.lineTo(point.dx * scaleX, point.dy * scaleY);
      }
      canvas.drawPath(path, paint);
    }
    final image = await recorder.endRecording().toImage(width.toInt(), height.toInt());
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    if (bytes == null) return null;
    return 'data:image/png;base64,${base64Encode(bytes.buffer.asUint8List())}';
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text('Digital signature *', style: TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        const Text('Sign with a finger or a mouse.', style: TextStyle(color: Color(0xFF64748B))),
        const SizedBox(height: 8),
        DecoratedBox(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: const Color(0xFFCBD5E1)),
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: SizedBox(
              height: 160,
              width: double.infinity,
              child: GestureDetector(
                onPanStart: (details) => _start(details.localPosition),
                onPanUpdate: (details) => _move(details.localPosition),
                onPanEnd: (_) => _end(),
                onPanCancel: _end,
                child: CustomPaint(
                  painter: _SignaturePainter(_strokes),
                  child: const SizedBox.expand(),
                ),
              ),
            ),
          ),
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(onPressed: _strokes.isEmpty ? null : _clear, child: const Text('Clear signature')),
        ),
      ],
    );
  }
}

class _SignaturePainter extends CustomPainter {
  _SignaturePainter(this.strokes);
  final List<List<Offset>> strokes;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = const Color(0xFF0F172A)
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..style = PaintingStyle.stroke;
    for (final stroke in strokes) {
      if (stroke.length < 2) continue;
      final path = Path()..moveTo(stroke.first.dx, stroke.first.dy);
      for (final point in stroke.skip(1)) {
        path.lineTo(point.dx, point.dy);
      }
      canvas.drawPath(path, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _SignaturePainter oldDelegate) => true;
}
