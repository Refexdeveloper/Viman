import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

/// Opens the system print dialog for one visitor pass.
Future<void> printVisitorPass(Map pass) => printVisitorPasses([pass]);

/// Brother QL-820NWB 54 mm continuous paper (DK-N55224): 54 mm wide × 90 mm long.
final PdfPageFormat visitorCard = PdfPageFormat(
  54 * PdfPageFormat.mm,
  90 * PdfPageFormat.mm,
  marginLeft: 2 * PdfPageFormat.mm,
  marginRight: 2 * PdfPageFormat.mm,
  marginTop: 2 * PdfPageFormat.mm,
  marginBottom: 2 * PdfPageFormat.mm,
);

/// One 54 mm visitor card per visitor, in a single print job.
Future<void> printVisitorPasses(List<Map> passes) async {
  if (passes.isEmpty) return;
  final logoBytes = (await rootBundle.load('assets/refexone-logo.png')).buffer.asUint8List();
  final title = passes.length == 1 ? 'Viman ${passes.first['registrationNo'] ?? 'pass'}' : 'Viman ${passes.length} passes';
  await Printing.layoutPdf(
    name: title,
    format: visitorCard,
    dynamicLayout: false,
    onLayout: (format) async {
      final doc = pw.Document();
      for (final pass in passes) {
        doc.addPage(
          pw.Page(
            pageFormat: visitorCard,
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
  final body = pw.TextStyle(fontSize: 8.5, color: PdfColors.black);
  final heading = pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold, color: PdfColors.black);
  final footer = pw.TextStyle(fontSize: 7.5, fontStyle: pw.FontStyle.italic, color: PdfColors.black);
  final email = '${pass['email'] ?? ''}'.trim();
  final time = '${pass['arrivalTime'] ?? ''}'.trim();
  return pw.Container(
    width: double.infinity,
    height: double.infinity,
    padding: const pw.EdgeInsets.fromLTRB(4.5, 6, 4.5, 5.5),
    decoration: pw.BoxDecoration(
      color: PdfColors.white,
      border: pw.Border.all(color: PdfColors.black, width: 0.8),
      borderRadius: pw.BorderRadius.circular(6),
    ),
    child: pw.Column(
      crossAxisAlignment: pw.CrossAxisAlignment.center,
      children: [
        pw.Image(pw.MemoryImage(logoBytes), height: 20),
        if (photo != null) ...[
          pw.SizedBox(height: 4.5),
          pw.Image(pw.MemoryImage(photo), width: 45, height: 45, fit: pw.BoxFit.cover),
        ],
        pw.SizedBox(height: 5),
        pw.Text('Visitor Details:', style: heading, textAlign: pw.TextAlign.center),
        pw.SizedBox(height: 2),
        pw.Text('${pass['name'] ?? ''}', style: body, textAlign: pw.TextAlign.center),
        pw.SizedBox(height: 2),
        pw.Text('${pass['mobile'] ?? ''}', style: body, textAlign: pw.TextAlign.center),
        if (email.isNotEmpty && email != 'null') ...[
          pw.SizedBox(height: 2),
          pw.Text(email, style: body, textAlign: pw.TextAlign.center),
        ],
        pw.SizedBox(height: 5),
        pw.Text('Host Details:', style: heading, textAlign: pw.TextAlign.center),
        pw.SizedBox(height: 2),
        pw.Text('Host: ${pass['hostName'] ?? ''}', style: body, textAlign: pw.TextAlign.center),
        pw.SizedBox(height: 2),
        pw.Text('Date: ${pass['visitDate'] ?? ''}', style: body, textAlign: pw.TextAlign.center),
        if (time.isNotEmpty && time != 'null') ...[
          pw.SizedBox(height: 2),
          pw.Text('Time: $time', style: body, textAlign: pw.TextAlign.center),
        ],
        pw.SizedBox(height: 2),
        pw.Text('Check Out Token: ${pass['registrationNo'] ?? ''}', style: body, textAlign: pw.TextAlign.center),
        pw.Spacer(),
        pw.Text('Please Return the Card to the Admin', style: footer, textAlign: pw.TextAlign.center),
        pw.Text('When Returning', style: footer, textAlign: pw.TextAlign.center),
      ],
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
