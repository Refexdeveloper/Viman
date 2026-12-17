import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'api.dart';
import 'desk_motion.dart';
import 'staff_app.dart';
import 'theme.dart';
import 'visitor_app.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const VimanApp());
}

class VimanApp extends StatelessWidget {
  const VimanApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Viman',
      debugShowCheckedModeBanner: false,
      theme: vimanTheme(),
      home: const HomeGate(),
    );
  }
}

class HomeGate extends StatefulWidget {
  const HomeGate({super.key});

  @override
  State<HomeGate> createState() => _HomeGateState();
}

class _HomeGateState extends State<HomeGate> {
  VimanApi? api;

  @override
  void initState() {
    super.initState();
    VimanApi.load().then((value) {
      if (mounted) setState(() => api = value);
    });
  }

  @override
  Widget build(BuildContext context) {
    final client = api;
    if (client == null) {
      return const Scaffold(body: RefexWash(child: Center(child: CircularProgressIndicator())));
    }
    final fromPhone = kIsWeb && (Uri.base.queryParameters['location'] ?? '').trim().isNotEmpty;
    if (fromPhone) return VisitorApp(api: client);
    return Scaffold(
      body: RefexWash(
        child: SafeArea(
          child: ListView(
            padding: const EdgeInsets.all(24),
            children: [
              const DeskFadeUp(child: RefexLogo(width: 156)),
              const SizedBox(height: 16),
              const DeskFadeUp(delay: Duration(milliseconds: 40), child: Text('Viman', style: TextStyle(fontSize: 32, fontWeight: FontWeight.w700, color: ink))),
              const SizedBox(height: 8),
              const DeskFadeUp(
                delay: Duration(milliseconds: 80),
                child: Text('Sign in. The role on the account opens the right desk.', style: TextStyle(color: muted)),
              ),
              const SizedBox(height: 20),
              Align(alignment: Alignment.centerLeft, child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 480), child: DeskLogin(api: client))),
            ],
          ),
        ),
      ),
    );
  }
}

/// Visitor accounts stay on the registration desk. Reception and admin open the staff desk.
bool visitorRole(Map<String, dynamic> session) {
  final user = session['user'];
  if (user is! Map) return false;
  final names = '${user['role'] ?? ''}'.split(',').map((part) => part.trim()).where((part) => part.isNotEmpty).toSet();
  const staff = {'Super Administrator', 'Administrator', 'Reception', 'HR', 'Employee'};
  if (names.intersection(staff).isNotEmpty) return false;
  return names.contains('Visitor') || names.contains('Towers') || names.contains('Bazullah');
}

class DeskLogin extends StatefulWidget {
  const DeskLogin({super.key, required this.api});
  final VimanApi api;

  @override
  State<DeskLogin> createState() => _DeskLoginState();
}

class _DeskLoginState extends State<DeskLogin> {
  final email = TextEditingController();
  final password = TextEditingController();
  late final address = TextEditingController(text: widget.api.base);
  var error = '';
  var busy = false;

  @override
  void dispose() {
    email.dispose();
    password.dispose();
    address.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      if (!deployedWeb) {
        final typed = address.text.trim();
        final next = typed.isNotEmpty ? normalizeApiOrigin(typed) : compileTimeApiBase();
        if (next == null) throw ApiException('Enter the API address.');
        widget.api.base = next;
        await widget.api.rememberBase();
      }
      final body = {
        'email': email.text.trim(),
        'password': password.text,
      };
      await widget.api.send('/auth/login', method: 'POST', body: body);
      final data = await widget.api.send('/auth/me');
      if (data is! Map || data['user'] is! Map) {
        throw ApiException('Signed in, but the desk session was not kept.');
      }
      final session = Map<String, dynamic>.from(data);
      if (!mounted) return;
      final user = Map<String, dynamic>.from(session['user'] as Map);
      final location = user['location'] is Map ? Map<String, dynamic>.from(user['location'] as Map) : null;
      if (visitorRole(session)) {
        if (location == null || '${location['id'] ?? ''}'.trim().isEmpty) {
          await widget.api.signOut();
          throw ApiException('This visitor account has no location.');
        }
        await Navigator.of(context).push(MaterialPageRoute(
          builder: (_) => VisitorApp(
            api: widget.api,
            initialLocation: location,
            onSignOut: () async {
              await widget.api.signOut();
            },
          ),
        ));
        return;
      }
      await Navigator.of(context).push(MaterialPageRoute(
        builder: (_) => StaffApp(api: widget.api, session: session),
      ));
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return DeskFadeUp(
      delay: const Duration(milliseconds: 120),
      child: HighlightShell(
        tone: CardTone.teal,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(children: [
              SoftIcon(Icons.login, color: teal),
              SizedBox(width: 12),
              Expanded(child: Text('Sign in', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: ink))),
            ]),
            const SizedBox(height: 8),
            const Text('A visitor account opens registration. Reception opens the dashboard. Admin sees every location.', style: TextStyle(color: muted, height: 1.35)),
            const SizedBox(height: 16),
            if (!deployedWeb) ...[
              TextField(
                controller: address,
                decoration: labeledField('API ADDRESS', Icons.dns_outlined, hint: suggestedServer),
                keyboardType: TextInputType.url,
                autocorrect: false,
              ),
              const SizedBox(height: 12),
            ],
            TextField(controller: email, decoration: labeledField('EMAIL', Icons.mail_outline), keyboardType: TextInputType.emailAddress),
            const SizedBox(height: 12),
            TextField(controller: password, decoration: labeledField('PASSWORD', Icons.lock_outline), obscureText: true, onSubmitted: (_) => busy ? null : submit()),
            if (error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error, style: const TextStyle(color: Color(0xFFE5304A)))),
            const SizedBox(height: 16),
            DeskAction(onPressed: busy ? null : submit, color: teal, child: iconText(Icons.login, busy ? 'Signing in…' : 'Sign in')),
          ],
        ),
      ),
    );
  }
}
