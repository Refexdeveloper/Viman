import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

/// Opens the system print dialog for one visitor pass.
Future<void> printVisitorPass(Map pass) => printVisitorPasses([pass]);

/// One printed page per visitor, in a single print job.
/// The page size is the paper the printer (or the print dialog) selected, so the
/// same card prints on A4, Letter, and label printers.
Future<void> printVisitorPasses(List<Map> passes) async {
  if (passes.isEmpty) return;
  final logoBytes = (await rootBundle.load('assets/refexone-logo.png')).buffer.asUint8List();
  final title = passes.length == 1 ? 'Viman ${passes.first['registrationNo'] ?? 'pass'}' : 'Viman ${passes.length} passes';
  await Printing.layoutPdf(
    name: title,
    onLayout: (format) async {
      final page = format.width > 120 && format.height > 120 ? format : PdfPageFormat.a4;
      final doc = pw.Document();
      for (final pass in passes) {
        doc.addPage(
          pw.Page(
            pageFormat: page,
            margin: const pw.EdgeInsets.all(28),
            build: (context) => _passBody(pass, logoBytes),
          ),
        );
      }
      return doc.save();
    },
  );
}

pw.Widget _passBody(Map pass, Uint8List logoBytes) {
  final photo = imageBytes(photoBytesOfPass(pass));
  final signature = imageBytes(signatureBytesOfPass(pass));
  final qr = imageBytes(qrBytesOf(pass));
  return pw.Center(
    child: pw.Container(
      width: 320,
      padding: const pw.EdgeInsets.all(16),
      decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColor.fromInt(0xFFCBD5E1), width: 1)),
      child: pw.Column(
        mainAxisSize: pw.MainAxisSize.min,
        crossAxisAlignment: pw.CrossAxisAlignment.center,
        children: [
          pw.Image(pw.MemoryImage(logoBytes), width: 140),
          pw.SizedBox(height: 12),
          pw.Text(
            'VISITOR PASS',
            style: pw.TextStyle(fontSize: 12, letterSpacing: 1.2, color: PdfColor.fromInt(0xFF0C6E75), fontWeight: pw.FontWeight.bold),
          ),
          if (photo != null) ...[
            pw.SizedBox(height: 12),
            pw.ClipRRect(
              horizontalRadius: 8,
              verticalRadius: 8,
              child: pw.Image(pw.MemoryImage(photo), width: 130, height: 150, fit: pw.BoxFit.cover),
            ),
          ],
          pw.SizedBox(height: 8),
          pw.Text('${pass['name'] ?? ''}', style: pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold), textAlign: pw.TextAlign.center),
          pw.Text('Visitor ID: ${pass['registrationNo'] ?? ''}'),
          pw.SizedBox(height: 10),
          pw.Text('${pass['company'] ?? ''}', textAlign: pw.TextAlign.center),
          pw.Text('${pass['purpose'] ?? ''}', textAlign: pw.TextAlign.center),
          pw.Text('${pass['hostName'] ?? ''} · ${pass['departmentName'] ?? ''}', textAlign: pw.TextAlign.center),
          pw.Text('${pass['visitDate'] ?? ''} · ${pass['locationName'] ?? ''}', textAlign: pw.TextAlign.center),
          if (qr != null) ...[
            pw.SizedBox(height: 12),
            pw.Image(pw.MemoryImage(qr), width: 96, height: 96),
          ],
          if (signature != null) ...[
            pw.SizedBox(height: 12),
            pw.Text('Signature', style: pw.TextStyle(fontSize: 10, color: PdfColor.fromInt(0xFF64748B))),
            pw.SizedBox(height: 4),
            pw.Image(pw.MemoryImage(signature), height: 56),
          ],
        ],
      ),
    ),
  );
}

/// JPEG or PNG bytes only. Anything else is left off the card so the print still goes through.
Uint8List? imageBytes(Uint8List? bytes) {
  if (bytes == null || bytes.length < 8) return null;
  final jpeg = bytes[0] == 0xFF && bytes[1] == 0xD8;
  final png = bytes[0] == 0x89 && bytes[1] == 0x50;
  return jpeg || png ? bytes : null;
}

Uint8List? qrBytesOf(Map pass) {
  final qr = '${pass['qrDataUrl'] ?? ''}';
  return Uri.tryParse(qr)?.data?.contentAsBytes();
}

/// The signature drawn on the registration form, as raw PNG bytes.
Uint8List? signatureBytesOfPass(Map pass) {
  final raw = pass['signatureBytes'];
  if (raw is Uint8List && raw.isNotEmpty) return raw;
  if (raw is List<int> && raw.isNotEmpty) return Uint8List.fromList(raw);
  final data = '${pass['signature'] ?? ''}';
  final comma = data.indexOf(',');
  if (comma < 0) return null;
  try {
    final bytes = base64Decode(data.substring(comma + 1));
    return bytes.isEmpty ? null : bytes;
  } catch (_) {
    return null;
  }
}

/// The visitor photograph already on the pass, as raw image bytes.
Uint8List? photoBytesOfPass(Map pass) {
  final raw = pass['photoBytes'];
  if (raw is Uint8List && raw.isNotEmpty) return raw;
  if (raw is List<int> && raw.isNotEmpty) return Uint8List.fromList(raw);
  final data = '${pass['photo'] ?? ''}';
  final comma = data.indexOf(',');
  if (comma < 0) return null;
  try {
    final bytes = base64Decode(data.substring(comma + 1));
    return bytes.isEmpty ? null : bytes;
  } catch (_) {
    return null;
  }
}
