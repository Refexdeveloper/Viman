import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

/// Opens the system print dialog for one visitor pass.
Future<void> printVisitorPass(Map pass) => printVisitorPasses([pass]);

/// One printed page per visitor, in a single print job.
Future<void> printVisitorPasses(List<Map> passes) async {
  if (passes.isEmpty) return;
  final logoBytes = (await rootBundle.load('assets/refexone-logo.png')).buffer.asUint8List();
  final doc = pw.Document();
  for (final pass in passes) {
    final photo = photoBytesOfPass(pass);
    final signature = signatureBytesOfPass(pass);
    doc.addPage(
      pw.Page(
        pageFormat: PdfPageFormat.a5,
        build: (context) => pw.Column(
          crossAxisAlignment: pw.CrossAxisAlignment.center,
          children: [
            pw.Image(pw.MemoryImage(logoBytes), width: 140),
            pw.SizedBox(height: 16),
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
            pw.Text('${pass['name'] ?? ''}', style: pw.TextStyle(fontSize: 22, fontWeight: pw.FontWeight.bold)),
            pw.Text('Visitor ID: ${pass['registrationNo'] ?? ''}'),
            pw.SizedBox(height: 10),
            pw.Text('${pass['company'] ?? ''}'),
            pw.Text('${pass['purpose'] ?? ''}'),
            pw.Text('${pass['hostName'] ?? ''} · ${pass['departmentName'] ?? ''}'),
            pw.Text('${pass['visitDate'] ?? ''} · ${pass['locationName'] ?? ''}'),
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
  final title = passes.length == 1 ? 'Viman ${passes.first['registrationNo'] ?? 'pass'}' : 'Viman ${passes.length} passes';
  await Printing.layoutPdf(name: title, onLayout: (format) async => doc.save());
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
