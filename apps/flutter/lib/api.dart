import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'http_client.dart' if (dart.library.html) 'http_client_web.dart';

const serverKey = 'viman.apiBase';
const sessionKey = 'viman.session';
const suggestedServer = 'http://127.0.0.1:4000';
const hostedDeskHost = 'viman.refexone.com';

/// `--dart-define=API_BASE` for an http(s) origin, or that origin plus `/backend`.
String? compileTimeApiBase() {
  const defined = String.fromEnvironment('API_BASE');
  return normalizeApiOrigin(defined);
}

/// An http(s) origin, or that origin plus `/backend`. No query or fragment.
/// The hosted desk uses the website plus `/backend`, because the phone cannot open port 4000.
String? normalizeApiOrigin(String raw) {
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return null;
  final uri = Uri.tryParse(trimmed);
  if (uri == null || !uri.hasScheme) return null;
  if (uri.scheme != 'http' && uri.scheme != 'https') return null;
  if (uri.host.isEmpty || uri.userInfo.isNotEmpty) return null;
  if (uri.hasQuery || uri.fragment.isNotEmpty) return null;
  final path = uri.path.replaceAll(RegExp(r'/+$'), '');
  if (path.isNotEmpty && path != '/backend') return null;
  final host = uri.host.toLowerCase();
  final port = uri.hasPort ? ':${uri.port}' : '';
  if (path.isEmpty && uri.scheme == 'https' && host == hostedDeskHost) {
    return 'https://$hostedDeskHost/backend';
  }
  return '${uri.scheme}://$host$port$path';
}

bool isApiOrigin(String raw) => normalizeApiOrigin(raw) != null;

/// A hosted site. Localhost still shows the desk address so a developer can point at port 4000.
bool get deployedWeb {
  if (!kIsWeb) return false;
  final host = Uri.base.host.toLowerCase();
  return host.isNotEmpty && host != 'localhost' && host != '127.0.0.1' && host != '::1' && host != '[::1]';
}

/// Same origin as the page, so a deployed build never needs a separate API host on screen.
String pageOrigin() {
  final origin = Uri.base.origin;
  return origin.endsWith('/') ? origin.substring(0, origin.length - 1) : origin;
}

class ApiException implements Exception {
  ApiException(this.message);
  final String message;
  @override
  String toString() => message;
}

class VimanApi {
  VimanApi(this.base, {this.session});

  String base;
  String? session;

  static Future<VimanApi> load() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = (prefs.getString(serverKey) ?? '').trim();
    final defined = compileTimeApiBase() ?? '';
    final String base;
    if (deployedWeb) {
      base = pageOrigin();
    } else if (defined.isNotEmpty) {
      base = defined;
    } else if (saved.isNotEmpty) {
      base = saved;
    } else {
      base = '';
    }
    return VimanApi(base, session: prefs.getString(sessionKey));
  }

  Future<void> rememberBase() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(serverKey, base.trim());
  }

  Future<void> rememberSession() async {
    final prefs = await SharedPreferences.getInstance();
    final value = session;
    if (value == null || value.isEmpty) {
      await prefs.remove(sessionKey);
    } else {
      await prefs.setString(sessionKey, value);
    }
  }

  Future<dynamic> send(
    String path, {
    String method = 'GET',
    Map<String, String>? query,
    Object? body,
    Duration timeout = const Duration(seconds: 40),
  }) async {
    final root = _requestBase();
    if (root.isEmpty) throw ApiException('Enter the desk address first.');
    final uri = Uri.parse('$root$path').replace(queryParameters: query);
    final request = http.Request(method, uri);
    // The phone app stores the session and sends it. The browser stores the httpOnly cookie itself.
    if (!kIsWeb && session != null && session!.isNotEmpty) request.headers['cookie'] = session!;
    if (method != 'GET' && method != 'HEAD') request.headers['X-Viman-Request'] = '1';
    if (body != null) {
      request.headers['content-type'] = 'application/json';
      request.body = jsonEncode(body);
    }
    final http.Response response;
    try {
      final streamed = await newHttpClient().send(request).timeout(timeout);
      response = await http.Response.fromStream(streamed);
    } catch (error) {
      throw ApiException('The desk could not be reached. Check the address and Wi-Fi.');
    }
    final setCookie = response.headers['set-cookie'];
    if (setCookie != null && setCookie.contains('viman_session')) {
      session = setCookie.split(';').first;
      await rememberSession();
    }
    dynamic data;
    if (response.body.isNotEmpty) {
      try {
        data = jsonDecode(response.body);
      } catch (_) {
        data = {};
      }
    }
    if (response.statusCode >= 400) {
      throw ApiException(_message(data, response.statusCode));
    }
    return data;
  }

  /// A CSV report for the same filters as the reports list.
  Future<Uint8List> csv(String path, {Map<String, String>? query}) async {
    final root = _requestBase();
    if (root.isEmpty) throw ApiException('Enter the desk address first.');
    final uri = Uri.parse('$root$path').replace(queryParameters: query);
    final request = http.Request('GET', uri);
    if (!kIsWeb && session != null && session!.isNotEmpty) request.headers['cookie'] = session!;
    final http.Response response;
    try {
      final streamed = await newHttpClient().send(request).timeout(const Duration(seconds: 40));
      response = await http.Response.fromStream(streamed);
    } catch (_) {
      throw ApiException('The desk could not be reached. Check the address and Wi-Fi.');
    }
    if (response.statusCode >= 400) {
      dynamic data;
      try {
        data = jsonDecode(response.body);
      } catch (_) {
        data = {};
      }
      throw ApiException(_message(data, response.statusCode));
    }
    return response.bodyBytes;
  }

  /// A file response, such as a visitor photograph. Empty when the desk has no image.
  Future<Uint8List?> bytes(String path) async {
    final root = _requestBase();
    if (root.isEmpty) return null;
    final request = http.Request('GET', Uri.parse('$root$path'));
    if (!kIsWeb && session != null && session!.isNotEmpty) request.headers['cookie'] = session!;
    try {
      final streamed = await newHttpClient().send(request).timeout(const Duration(seconds: 40));
      final response = await http.Response.fromStream(streamed);
      if (response.statusCode >= 400 || response.bodyBytes.isEmpty) return null;
      final type = response.headers['content-type'] ?? '';
      if (!type.startsWith('image/')) return null;
      return response.bodyBytes;
    } catch (_) {
      return null;
    }
  }

  /// Chrome opens on localhost. A cookie set by 127.0.0.1 is not sent back to that page.
  String _requestBase() {
    final root = base.trim().replaceAll(RegExp(r'/+$'), '');
    if (!kIsWeb || root.isEmpty) return root;
    final api = Uri.tryParse(root);
    if (api == null || !api.hasScheme) return root;
    final pageHost = Uri.base.host;
    final apiLoopback = api.host == 'localhost' || api.host == '127.0.0.1';
    final pageLoopback = pageHost == 'localhost' || pageHost == '127.0.0.1';
    if (apiLoopback && pageLoopback && api.host != pageHost) {
      return api.replace(host: pageHost).toString().replaceAll(RegExp(r'/+$'), '');
    }
    return root;
  }

  Future<void> signOut() async {
    try {
      await send('/auth/logout', method: 'POST');
    } catch (_) {}
    session = null;
    await rememberSession();
  }
}

String _message(dynamic data, int status) {
  if (data is Map && data['message'] != null) {
    final message = data['message'];
    if (message is List) return message.map((item) => '$item').join('\n');
    return '$message';
  }
  if (status == 401) return 'Sign in required.';
  return 'Something went wrong.';
}

bool looksLikeAadhaar(String value) {
  final digits = value.replaceAll(RegExp(r'\D'), '');
  return digits.length == 12 && RegExp(r'^\d{12}$').hasMatch(digits);
}
