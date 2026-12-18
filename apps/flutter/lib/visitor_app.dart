import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';

import 'api.dart';
import 'desk_motion.dart';
import 'pass_print.dart';
import 'phone.dart';
import 'register_style.dart';
import 'signature_pad.dart';
import 'theme.dart';

class VisitorApp extends StatefulWidget {
  const VisitorApp({super.key, required this.api, this.staff = false, this.initialLocation, this.onSignOut});
  final VimanApi api;
  final bool staff;
  final Map<String, dynamic>? initialLocation;
  final Future<void> Function()? onSignOut;

  @override
  State<VisitorApp> createState() => _VisitorAppState();
}

class _VisitorAppState extends State<VisitorApp> {
  var step = 1;
  var formEpoch = 0;
  var openingLink = false;
  var openedFromLink = false;
  var linkError = '';
  Map<String, dynamic>? location;
  Map<String, dynamic>? prefill;

  @override
  void initState() {
    super.initState();
    if (widget.api.base.trim().isEmpty) {
      final defined = compileTimeApiBase();
      if (defined != null) widget.api.base = defined;
    }
    final link = kIsWeb ? Uri.base.queryParameters : const <String, String>{};
    final code = (link['location'] ?? '').trim();
    final apiParam = (link['api'] ?? '').trim();
    final apiGiven = RegExp(r'^https?:\/\/[^/\s]+(?::\d+)?$', caseSensitive: false).hasMatch(apiParam);
    // A scanned code carries the desk API. A phone on the Wi-Fi is not a same-origin deploy.
    if (apiGiven) {
      widget.api.base = apiParam;
      widget.api.rememberBase();
    } else if (deployedWeb && widget.api.base.trim().isEmpty) {
      widget.api.base = pageOrigin();
    }
    if (code.isNotEmpty && widget.initialLocation == null && widget.api.base.trim().isNotEmpty) {
      openedFromLink = true;
      openingLink = true;
      _openFromLink(code);
      return;
    }
    final chosen = widget.initialLocation;
    if (chosen != null) {
      location = Map<String, dynamic>.from(chosen);
      step = 2;
      return;
    }
    if (widget.api.base.trim().isNotEmpty) step = 1;
  }

  Future<dynamic> _publicLocations() async {
    try {
      return await widget.api.send('/public/locations');
    } catch (_) {
      final page = Uri.base;
      final current = Uri.tryParse(widget.api.base.trim());
      if (!kIsWeb || page.host.isEmpty || current?.port == 4000) rethrow;
      // A failed lookup must not replace a saved address or API_BASE with loopback.
      if (page.host == '127.0.0.1' || page.host == '::1' || page.host == '[::1]') rethrow;
      if (compileTimeApiBase() != null && widget.api.base.trim() == compileTimeApiBase()) rethrow;
      widget.api.base = '${page.scheme}://${page.host}:4000';
      return widget.api.send('/public/locations');
    }
  }

  Future<void> _openFromLink(String code) async {
    try {
      final data = await _publicLocations();
      final sites = _list(data, 'locations');
      final site = sites.where((item) => '${item['code']}'.toLowerCase() == code.toLowerCase()).firstOrNull;
      if (!mounted) return;
      setState(() {
        openingLink = false;
        if (site != null) {
          location = site;
          prefill = null;
          step = 2;
        } else {
          linkError = 'This code does not match a location on the desk. Scan the code on the start screen again.';
        }
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          openingLink = false;
          linkError = 'This phone could not open the registration form. Stay on the same Wi-Fi as the desk and scan the code again.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final onChoice = step == 3 || step == 4;
    return PopScope(
      canPop: !onChoice,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop || !onChoice) return;
        setState(() {
          prefill = null;
          step = 2;
        });
      },
      child: _flow(context),
    );
  }

  Widget _flow(BuildContext context) {
    if (openingLink) {
      return const Scaffold(body: RefexWash(child: Center(child: CircularProgressIndicator())));
    }
    if (linkError.isNotEmpty) {
      return Scaffold(
        body: RefexWash(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(linkError, textAlign: TextAlign.center, style: const TextStyle(color: ink, fontSize: 18, height: 1.4)),
            ),
          ),
        ),
      );
    }
    if (step == 1 || location == null) {
      return LocationScreen(
        api: widget.api,
        staff: widget.staff,
        onChosen: (site) => setState(() {
          location = site;
          step = 2;
        }),
      );
    }
    if (step == 2) {
      return SiteMenu(
        api: widget.api,
        location: location!,
        onNewVisitor: () => setState(() {
          prefill = null;
          step = 3;
        }),
        onReturning: () => setState(() => step = 4),
        onChangeLocation: widget.initialLocation == null && !openedFromLink ? () => setState(() => step = 1) : null,
        onSignOut: widget.onSignOut == null
            ? null
            : () async {
                final nav = Navigator.of(context);
                await widget.onSignOut!();
                if (nav.canPop()) nav.pop();
              },
      );
    }
    if (step == 4) {
      return ReturningScreen(
        api: widget.api,
        location: location!,
        onChosen: (filled) => setState(() {
          prefill = filled;
          formEpoch++;
          step = 3;
        }),
        onBack: () => setState(() => step = 2),
      );
    }
    final filled = prefill;
    return RegisterScreen(
      key: ValueKey(formEpoch),
      api: widget.api,
      staff: widget.staff,
      location: location!,
      prefill: filled,
      onMenu: () => setState(() {
        prefill = null;
        step = 2;
      }),
      onRegistered: (passes) {
        setState(() {
          prefill = null;
          step = 2;
        });
        final count = passes.length;
        final message = count > 1 ? 'Saved $count visitors. Choose the next visit.' : 'Saved. Choose the next visit.';
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(message),
            action: passes.isEmpty
                ? null
                : SnackBarAction(label: count > 1 ? 'Print all' : 'Print', onPressed: () => printVisitorPasses(passes)),
          ),
        );
      },
    );
  }
}

class LocationScreen extends StatefulWidget {
  const LocationScreen({super.key, required this.api, required this.staff, required this.onChosen});
  final VimanApi api;
  final bool staff;
  final ValueChanged<Map<String, dynamic>> onChosen;

  @override
  State<LocationScreen> createState() => _LocationScreenState();
}

class _LocationScreenState extends State<LocationScreen> {
  List<Map<String, dynamic>> locations = [];
  var error = '';
  var loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      loading = true;
      error = '';
    });
    try {
      final data = await widget.api.send(widget.staff ? '/locations' : '/public/locations');
      final list = _list(data, 'locations');
      setState(() => locations = list);
      if (list.isEmpty) setState(() => error = 'No locations are open for registration.');
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(title: const Text('Choose a location')),
      body: RefexWash(
        child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const DeskFadeUp(child: RefexLogo()),
          const SizedBox(height: 16),
          const DeskFadeUp(delay: Duration(milliseconds: 40), child: Text('Where is this visit?', style: TextStyle(fontSize: 32, fontWeight: FontWeight.w800, color: ink))),
          const SizedBox(height: 8),
          const Text('Choose Towers or Bazullah. The next screen is the registration code, a new visitor, or a returning visitor.', style: TextStyle(color: muted)),
          const SizedBox(height: 24),
          if (loading) const Center(child: CircularProgressIndicator()),
          if (error.isNotEmpty) Text(error, style: const TextStyle(color: Color(0xFFE5304A))),
          LayoutBuilder(
            builder: (context, constraints) {
              final sideBySide = constraints.maxWidth >= 800 && locations.length > 1;
              const tones = [CardTone.teal, CardTone.orange];
              final cards = [
                for (var i = 0; i < locations.length; i++)
                  DeskFadeUp(
                    delay: Duration(milliseconds: 80 + i * 50),
                    child: DeskGlow(
                      onTap: () => widget.onChosen(locations[i]),
                      paintGlow: false,
                      builder: (over) {
                        final tone = tones[i % tones.length];
                        return HighlightShell(
                          tone: tone,
                          hot: over,
                          padding: const EdgeInsets.fromLTRB(16, 16, 16, 20),
                          child: Row(
                            children: [
                              HoverSparkles(show: over, child: SoftIcon(Icons.apartment_rounded, color: tone.color, size: 52)),
                              const SizedBox(width: 14),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('${locations[i]['name']}', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: ink)),
                                    Text('${locations[i]['code'] ?? ''}'.toUpperCase(), style: const TextStyle(color: muted, fontSize: 12, letterSpacing: 0.8)),
                                  ],
                                ),
                              ),
                              _VisitChevron(hot: over, color: tone.color),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
              ];
              if (!sideBySide) {
                return Column(children: [for (final card in cards) Padding(padding: const EdgeInsets.only(bottom: 16), child: card)]);
              }
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  for (var i = 0; i < cards.length; i++) ...[
                    if (i > 0) const SizedBox(width: 16),
                    Expanded(child: cards[i]),
                  ],
                ],
              );
            },
          ),
          if (!loading && error.isNotEmpty) TextButton(onPressed: _load, child: const Text('Try again')),
        ],
        ),
      ),
    );
  }
}

class _VisitorBar extends StatefulWidget {
  const _VisitorBar({required this.api, required this.narrow, this.onSignOut});
  final VimanApi api;
  final bool narrow;
  final Future<void> Function()? onSignOut;

  @override
  State<_VisitorBar> createState() => _VisitorBarState();
}

class _VisitorBarState extends State<_VisitorBar> {
  var signedIn = false;

  @override
  void initState() {
    super.initState();
    if (widget.onSignOut != null) {
      signedIn = true;
      return;
    }
    widget.api.send('/auth/me').then((data) {
      if (!mounted) return;
      setState(() => signedIn = data is Map && data['user'] is Map);
    }).catchError((_) {});
  }

  Future<void> signOut() async {
    final nav = Navigator.of(context);
    if (widget.onSignOut != null) {
      await widget.onSignOut!();
    } else {
      await widget.api.signOut();
    }
    if (nav.canPop()) nav.pop();
  }

  @override
  Widget build(BuildContext context) {
    final logoWidth = widget.narrow ? 128.0 : 156.0;
    return Row(
      children: [
        SizedBox(width: logoWidth, child: RefexLogo(width: logoWidth)),
        const Spacer(),
        if (signedIn)
          FilledButton.icon(
            onPressed: signOut,
            style: FilledButton.styleFrom(backgroundColor: teal, foregroundColor: Colors.white),
            icon: const Icon(Icons.logout, size: 18),
            label: const Text('Sign out'),
          ),
      ],
    );
  }
}

class SiteMenu extends StatefulWidget {
  const SiteMenu({
    super.key,
    required this.api,
    required this.location,
    required this.onNewVisitor,
    required this.onReturning,
    this.onChangeLocation,
    this.onSignOut,
  });
  final VimanApi api;
  final Map<String, dynamic> location;
  final VoidCallback onNewVisitor;
  final VoidCallback onReturning;
  final VoidCallback? onChangeLocation;
  final Future<void> Function()? onSignOut;

  @override
  State<SiteMenu> createState() => _SiteMenuState();
}

class _SiteMenuState extends State<SiteMenu> {
  var tab = 0;

  @override
  Widget build(BuildContext context) {
    final api = widget.api;
    final location = widget.location;
    final onNewVisitor = widget.onNewVisitor;
    final onReturning = widget.onReturning;
    final onChangeLocation = widget.onChangeLocation;
    final onSignOut = widget.onSignOut;
    final wide = MediaQuery.sizeOf(context).width >= 800;
    final cards = [
      DeskFadeUp(
        delay: const Duration(milliseconds: 80),
        child: _ChoiceCard(
          tone: CardTone.teal,
          icon: Icons.person_add_alt_1_outlined,
          title: 'Register user',
          body: 'A blank registration for someone who has not visited before.',
          action: 'Register user',
          onPressed: onNewVisitor,
        ),
      ),
      DeskFadeUp(
        delay: const Duration(milliseconds: 130),
        child: _ChoiceCard(
          tone: CardTone.orange,
          icon: Icons.history,
          title: 'Returning visitor',
          body: 'Enter the mobile number, or take a photograph, and fill the form from that visit.',
          action: 'Returning visitor',
          onPressed: onReturning,
        ),
      ),
    ];
    final narrow = MediaQuery.sizeOf(context).width < 520;
    return Scaffold(
      backgroundColor: Colors.transparent,
      bottomNavigationBar: NavigationBar(
        selectedIndex: tab,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        onDestinationSelected: (value) => setState(() => tab = value),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.how_to_reg_outlined), label: 'Register'),
          NavigationDestination(icon: Icon(Icons.qr_code_2_outlined), label: 'QR'),
        ],
      ),
      body: tab == 1
          ? RefexWash(child: RegistrationQrPage(api: api, site: location))
          : RefexWash(
        child: SafeArea(
        child: ListView(
          padding: EdgeInsets.all(narrow ? 16 : 24),
          children: [
            _VisitorBar(api: api, onSignOut: onSignOut, narrow: narrow),
            const SizedBox(height: 16),
            const Text('Register a new visitor, or find someone who has been here before.', style: TextStyle(color: muted)),
            const SizedBox(height: 20),
            if (!wide) ...cards,
            if (wide)
              IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(child: cards[0]),
                    const SizedBox(width: 16),
                    Expanded(child: cards[1]),
                  ],
                ),
              ),
            if (onChangeLocation != null) ...[
              const SizedBox(height: 8),
              Center(child: TextButton.icon(onPressed: onChangeLocation, icon: const Icon(Icons.place_outlined), label: const Text('Change location'))),
            ],
          ],
        ),
        ),
      ),
    );
  }
}

class RegistrationQrPage extends StatefulWidget {
  const RegistrationQrPage({super.key, required this.api, required this.site});
  final VimanApi api;
  final Map<String, dynamic>? site;

  @override
  State<RegistrationQrPage> createState() => _RegistrationQrPageState();
}

class _RegistrationQrPageState extends State<RegistrationQrPage> {
  List<Map<String, dynamic>> locations = [];
  String locationId = '';
  var locationName = '';
  var url = '';
  Uint8List? qr;
  var error = '';
  var loading = true;

  @override
  void initState() {
    super.initState();
    final fixed = _siteId(widget.site);
    if (fixed != null) {
      locationId = fixed;
      locationName = '${widget.site?['name'] ?? ''}';
      _loadInvite();
    } else {
      _loadLocations();
    }
  }

  Future<void> _loadLocations() async {
    try {
      final data = await widget.api.send('/locations');
      final list = _locationRows(data);
      if (!mounted) return;
      setState(() {
        locations = list;
        error = list.isEmpty ? 'No locations are open for registration.' : '';
        loading = list.isNotEmpty;
      });
      if (list.length == 1) {
        locationId = '${list.first['id']}';
        locationName = '${list.first['name']}';
        await _loadInvite();
      } else if (mounted) {
        setState(() => loading = false);
      }
    } catch (err) {
      if (mounted) {
        setState(() {
          error = '$err';
          loading = false;
        });
      }
    }
  }

  Future<dynamic> _fetchInvite() async {
    final api = widget.api.base.trim();
    try {
      final origin = api.replaceFirst(RegExp(r'/backend/?$'), '');
      return await widget.api.send('/visitor-registrations/phone-invite', query: {
        'origin': origin,
        'locationId': locationId,
      });
    } catch (_) {
      final parsed = Uri.tryParse(api);
      final page = kIsWeb
          ? Uri.base.origin
          : parsed == null
              ? ''
              : parsed.replace(port: parsed.hasPort && parsed.port == 4000 ? 3000 : parsed.port).origin;
      return widget.api.send('/public/register-link', query: {
        'locationId': locationId,
        'page': page,
        'api': api,
      });
    }
  }

  Future<void> _loadInvite() async {
    if (locationId.isEmpty) return;
    setState(() {
      loading = true;
      error = '';
    });
    try {
      final data = await _fetchInvite();
      if (!mounted) return;
      final image = data is Map ? '${data['qrDataUrl'] ?? ''}' : '';
      final comma = image.indexOf(',');
      Uint8List? bytes;
      if (comma >= 0) {
        try {
          bytes = base64Decode(image.substring(comma + 1));
        } catch (_) {
          bytes = null;
        }
      }
      final link = data is Map ? '${data['url'] ?? ''}' : '';
      setState(() {
        qr = bytes;
        url = link;
        locationName = data is Map && '${data['locationName'] ?? ''}'.isNotEmpty ? '${data['locationName']}' : locationName;
        error = link.isEmpty ? 'The registration link is not configured.' : '';
        loading = false;
      });
    } catch (err) {
      if (mounted) {
        setState(() {
          error = '$err';
          loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text('Registration QR', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: ink)),
        const SizedBox(height: 8),
        const Text('Scan this code from a phone on the same network.', style: TextStyle(color: muted, height: 1.35)),
        if (locations.length > 1) ...[
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            key: ValueKey(locationId),
            initialValue: locationId.isEmpty ? null : locationId,
            decoration: const InputDecoration(labelText: 'LOCATION'),
            items: [for (final site in locations) DropdownMenuItem(value: '${site['id']}', child: Text('${site['name']}'))],
            onChanged: (value) {
              final id = value ?? '';
              final site = locations.where((item) => '${item['id']}' == id).firstOrNull;
              setState(() {
                locationId = id;
                locationName = '${site?['name'] ?? ''}';
                qr = null;
                url = '';
              });
              _loadInvite();
            },
          ),
        ],
        const SizedBox(height: 16),
        if (loading) const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator())),
        if (!loading && qr != null)
          DeskCard(
            child: Column(
              children: [
                if (locationName.isNotEmpty) Text(locationName, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: ink)),
                const SizedBox(height: 12),
                Image.memory(qr!, width: 220, height: 220),
                if (url.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  SelectableText(url, style: const TextStyle(color: muted)),
                ],
              ],
            ),
          ),
        if (error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(error, style: const TextStyle(color: Color(0xFFE5304A)))),
      ],
    );
  }
}

String? _siteId(Map<String, dynamic>? site) {
  final id = '${site?['id'] ?? ''}'.trim();
  return id.isEmpty ? null : id;
}

List<Map<String, dynamic>> _locationRows(dynamic data) {
  if (data is Map && data['locations'] is List) {
    return (data['locations'] as List).whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
  }
  return [];
}

class _VisitChevron extends StatefulWidget {
  const _VisitChevron({required this.hot, this.color = teal});
  final bool hot;
  final Color color;

  @override
  State<_VisitChevron> createState() => _VisitChevronState();
}

class _VisitChevronState extends State<_VisitChevron> with SingleTickerProviderStateMixin {
  late final AnimationController slide = AnimationController(vsync: this, duration: const Duration(milliseconds: 700));

  @override
  void didUpdateWidget(_VisitChevron old) {
    super.didUpdateWidget(old);
    if (widget.hot && !slide.isAnimating) slide.repeat(reverse: true);
    if (!widget.hot && slide.isAnimating) {
      slide.stop();
      slide.value = 0;
    }
  }

  @override
  void dispose() {
    slide.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.hot) return Icon(Icons.chevron_right, color: widget.color);
    return AnimatedBuilder(
      animation: slide,
      builder: (context, child) => Transform.translate(offset: Offset(6 * slide.value, 0), child: child),
      child: Icon(Icons.keyboard_double_arrow_right, color: widget.color),
    );
  }
}

class _ChoiceCard extends StatelessWidget {
  const _ChoiceCard({
    required this.tone,
    required this.icon,
    required this.title,
    required this.body,
    required this.action,
    required this.onPressed,
  });
  final CardTone tone;
  final IconData icon;
  final String title;
  final String body;
  final String action;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return DeskGlow(
      onTap: onPressed,
      paintGlow: false,
      builder: (over) => HighlightShell(
        tone: tone,
        hot: over,
        margin: const EdgeInsets.only(bottom: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            HoverSparkles(show: over, child: SoftIcon(icon, color: tone.color)),
            const SizedBox(height: 14),
            Text(title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: ink)),
            const SizedBox(height: 8),
            Text(body, style: const TextStyle(color: muted, height: 1.35)),
            const SizedBox(height: 16),
            DeskAction(expand: true, onPressed: onPressed, color: tone.color, child: iconText(icon, action)),
          ],
        ),
      ),
    );
  }
}

class ReturningScreen extends StatefulWidget {
  const ReturningScreen({super.key, required this.api, required this.location, required this.onChosen, required this.onBack});
  final VimanApi api;
  final Map<String, dynamic> location;
  final ValueChanged<Map<String, dynamic>> onChosen;
  final VoidCallback onBack;

  @override
  State<ReturningScreen> createState() => _ReturningScreenState();
}

class _ReturningScreenState extends State<ReturningScreen> {
  final mobile = TextEditingController();
  String? facePhoto;
  var faceConsent = false;
  List<Map<String, dynamic>> choices = [];
  var error = '';
  var note = '';
  var busy = false;

  @override
  void dispose() {
    mobile.dispose();
    super.dispose();
  }

  Future<void> search() async {
    final typed = mobile.text.trim();
    if (typed.isEmpty) {
      setState(() => error = 'Enter the mobile number.');
      return;
    }
    setState(() => busy = true);
    try {
      final data = await widget.api.send('/public/visitors', query: {'q': typed});
      final rows = _list(data, 'visitors');
      if (!mounted) return;
      if (rows.length == 1 && rows.first['mobileMatch'] == true) {
        await open(rows.first, typed);
        return;
      }
      setState(() {
        error = 'No visitor uses that mobile number.';
        note = '';
        choices = [];
      });
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> open(Map<String, dynamic> row, String typed) async {
    setState(() => busy = true);
    try {
      final data = await widget.api.send('/public/visitors/match', method: 'POST', body: {
        'visitorId': row['id'] ?? row['visitorId'],
        'mobile': typed,
      });
      if (data is! Map || !mounted) return;
      widget.onChosen(Map<String, dynamic>.from(data));
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> takeFacePhoto() async {
    try {
      final shot = await ImagePicker().pickImage(source: ImageSource.camera, imageQuality: 70, maxWidth: 1280);
      if (shot == null || !mounted) return;
      final bytes = await shot.readAsBytes();
      setState(() {
        facePhoto = 'data:image/jpeg;base64,${base64Encode(bytes)}';
        error = '';
      });
    } catch (_) {
      if (mounted) setState(() => error = 'The photograph could not be opened. Try again.');
    }
  }

  Future<void> findByFace() async {
    if (!faceConsent || facePhoto == null) {
      setState(() => error = 'Take a photograph and agree to face matching first.');
      return;
    }
    setState(() => busy = true);
    try {
      final data = await widget.api.send('/public/visitors/face', method: 'POST', body: {
        'photo': facePhoto,
        'locationId': '${widget.location['id']}',
        'faceMatchConsent': true,
      });
      if (data is! Map || !mounted) return;
      if (data['visitor'] is Map && '${data['proof'] ?? ''}'.isNotEmpty) {
        widget.onChosen(Map<String, dynamic>.from(data));
        return;
      }
      final next = _list(data, 'choices');
      setState(() {
        choices = next;
        note = '${data['note'] ?? ''}';
        error = next.isEmpty ? '${data['note'] ?? 'No returning visitor matched this photograph.'}' : '';
      });
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final shot = photoBytesOf(facePhoto);
    return Scaffold(
      appBar: AppBar(title: const Text('Returning visitor'), actions: [TextButton.icon(onPressed: widget.onBack, icon: const Icon(Icons.menu), label: const Text('Menu'))]),
      body: RefexWash(
        child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text('Find a previous visit at ${widget.location['name']} by mobile number.', style: const TextStyle(color: muted)),
          const SizedBox(height: 16),
          TextField(controller: mobile, decoration: labeledField('MOBILE NUMBER', Icons.phone_outlined), keyboardType: TextInputType.phone),
          const SizedBox(height: 12),
          FilledButton(onPressed: busy ? null : search, child: iconText(Icons.search, busy ? 'Searching…' : 'Find')),
          const SizedBox(height: 24),
          sectionHeading('Photograph', Icons.photo_camera_outlined),
          const SizedBox(height: 8),
          const Text('A strong match fills the visit. A face match does not check anyone in.', style: TextStyle(color: muted)),
          if (shot != null) Padding(padding: const EdgeInsets.only(top: 8), child: Image.memory(shot, height: 160, fit: BoxFit.contain)),
          const SizedBox(height: 8),
          FilledButton(onPressed: busy ? null : takeFacePhoto, child: iconText(Icons.photo_camera_outlined, facePhoto == null ? 'Take photograph' : 'Retake photograph')),
          CheckboxListTile(
            value: faceConsent,
            onChanged: busy ? null : (value) => setState(() => faceConsent = value ?? false),
            title: const Text('Use this photograph to find a returning visitor at this location.'),
            controlAffinity: ListTileControlAffinity.leading,
            contentPadding: EdgeInsets.zero,
          ),
          OutlinedButton(onPressed: busy ? null : findByFace, child: iconText(Icons.face_retouching_natural_outlined, 'Find from photograph')),
          if (note.isNotEmpty && error.isEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(note, style: const TextStyle(color: muted))),
          if (error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(error, style: const TextStyle(color: Color(0xFFE5304A), fontSize: 16, fontWeight: FontWeight.w600))),
          for (final row in choices)
            ListTile(
              leading: const Icon(Icons.person_outline, color: teal),
              title: Text('${row['name']}'),
              subtitle: Text('${row['mobileMasked'] ?? ''}'),
              onTap: busy ? null : () => open(row, '${row['mobile'] ?? ''}'),
            ),
        ],
        ),
      ),
    );
  }
}

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key, required this.api, required this.staff, required this.location, this.prefill, this.onMenu, this.onRegistered});
  final VimanApi api;
  final bool staff;
  final Map<String, dynamic> location;
  final Map<String, dynamic>? prefill;
  final VoidCallback? onMenu;
  final void Function(List<Map<String, dynamic>> passes)? onRegistered;

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final name = TextEditingController();
  final mobile = TextEditingController();
  final email = TextEditingController();
  final personalEmail = TextEditingController();
  final company = TextEditingController();
  final hostQuery = TextEditingController();
  final customPurpose = TextEditingController();
  final remarks = TextEditingController();
  final proofNumber = TextEditingController();
  final proofName = TextEditingController();
  final otp = TextEditingController();
  final members = <_GroupMember>[];

  List<Map<String, dynamic>> purposes = [];
  List<Map<String, dynamic>> hosts = [];
  late String locationId = '${widget.location['id']}';
  Uint8List? idPreview;
  String? ocrConfidence;
  String? purposeId;
  String? hostId;
  String proofType = 'DRIVING_LICENCE';
  var idEpoch = 0;
  var idClearToken = 0;
  String leadDial = '91';
  DateTime visitDate = DateTime.now();
  TimeOfDay arrival = TimeOfDay.now();
  String? photoData;
  String? signature;
  double? latitude;
  double? longitude;
  var privacy = false;
  var face = false;
  var otpRequired = false;
  var mailReady = false;
  String? mobileProof;
  var otpChannel = '';
  var otpSent = false;
  var resendWait = 0;
  Timer? _resendTimer;
  var note = '';
  String? visitorProof;
  List<Map<String, dynamic>> faceSuggestions = [];
  var faceNote = '';
  var busy = false;
  var reading = false;
  var error = '';

  @override
  void initState() {
    super.initState();
    final prior = widget.prefill;
    if (prior != null) {
      final visitor = prior['visitor'] is Map ? prior['visitor'] as Map : const {};
      final visit = prior['visit'] is Map ? prior['visit'] as Map : null;
      visitorProof = '${prior['proof'] ?? ''}';
      name.text = '${visitor['name'] ?? ''}';
      mobile.text = '${visitor['mobile'] ?? ''}';
      _applyStoredMobile(mobile.text);
      email.text = '${visitor['email'] ?? ''}';
      personalEmail.text = '${visitor['personalEmail'] ?? ''}';
      company.text = '${visitor['company'] ?? ''}';
      if (visit != null && '${visit['locationId'] ?? ''}' == locationId) {
        if (visit['purposeId'] != null) purposeId = '${visit['purposeId']}';
        customPurpose.text = '${visit['customPurpose'] ?? ''}';
        remarks.text = '${visit['remarks'] ?? ''}';
        if (visit['hostEmployeeId'] != null) hostId = '${visit['hostEmployeeId']}';
        hostQuery.text = '${visit['hostName'] ?? ''}';
      }
    }
    otp.addListener(_dropCodeProof);
    mobile.addListener(_dropMobileProof);
    email.addListener(_dropEmailProof);
    for (final field in [name, mobile, email, personalEmail, company, hostQuery, customPurpose, remarks, proofNumber, proofName, otp]) {
      field.addListener(_onFormChanged);
    }
    _load();
  }

  void _applyStoredMobile(String raw) {
    final trimmed = raw.trim();
    if (!trimmed.startsWith('+')) return;
    final digits = trimmed.replaceAll(RegExp(r'\D'), '');
    final countries = [...dialCountries]..sort((a, b) => b.dial.length.compareTo(a.dial.length));
    for (final country in countries) {
      if (!digits.startsWith(country.dial) || digits.length <= country.dial.length) continue;
      leadDial = country.dial;
      mobile.text = digits.substring(country.dial.length);
      return;
    }
  }

  void _onFormChanged() {
    if (mounted) setState(() {});
  }

  void _dropCodeProof() {
    if (mobileProof == null || mobileProof!.isEmpty) return;
    setState(() {
      mobileProof = null;
      note = '';
    });
  }

  void _dropMobileProof() {
    if ((mobileProof == null || mobileProof!.isEmpty) && !otpSent && note.isEmpty) return;
    _resendTimer?.cancel();
    otp.removeListener(_dropCodeProof);
    otp.clear();
    otp.addListener(_dropCodeProof);
    setState(() {
      mobileProof = null;
      otpSent = false;
      resendWait = 0;
      note = '';
    });
  }

  void _dropEmailProof() {
    if (otpChannel != 'email') return;
    if ((mobileProof == null || mobileProof!.isEmpty) && !otpSent && note.isEmpty) return;
    _resendTimer?.cancel();
    otp.removeListener(_dropCodeProof);
    otp.clear();
    otp.addListener(_dropCodeProof);
    setState(() {
      mobileProof = null;
      otpSent = false;
      resendWait = 0;
      note = '';
      error = 'The email changed. Send the code again.';
    });
  }

  void _armResend(int seconds) {
    _resendTimer?.cancel();
    resendWait = seconds;
    if (seconds <= 0) return;
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (resendWait <= 1) {
        timer.cancel();
        setState(() => resendWait = 0);
        return;
      }
      setState(() => resendWait -= 1);
    });
  }

  @override
  void dispose() {
    _resendTimer?.cancel();
    otp.removeListener(_dropCodeProof);
    mobile.removeListener(_dropMobileProof);
    email.removeListener(_dropEmailProof);
    for (final field in [name, mobile, email, personalEmail, company, hostQuery, customPurpose, remarks, proofNumber, proofName, otp]) {
      field.removeListener(_onFormChanged);
    }
    for (final field in [name, mobile, email, personalEmail, company, hostQuery, customPurpose, remarks, proofNumber, proofName, otp]) {
      field.dispose();
    }
    for (final member in members) {
      member.name.removeListener(_onFormChanged);
      member.mobile.removeListener(_onFormChanged);
      member.email.removeListener(_onFormChanged);
      member.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final purposePath = widget.staff ? '/purposes/active' : '/public/purposes';
      final purposeData = await widget.api.send(purposePath);
      if (!widget.staff) {
        final otpData = await widget.api.send('/public/otp');
        otpRequired = otpData is Map && otpData['required'] == true;
        mailReady = otpData is Map && otpData['mail'] == true;
      }
      setState(() => purposes = _list(purposeData, 'purposes'));
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  Future<void> searchHosts(String value) async {
    if (value.trim().length < 2) {
      setState(() => hosts = []);
      return;
    }
    final path = widget.staff ? '/visitor-registrations/hosts' : '/public/hosts';
    final data = await widget.api.send(path, query: {'q': value.trim(), 'locationId': locationId});
    if (mounted) setState(() => hosts = _list(data, 'hosts'));
  }

  /// The camera or photo picker must start immediately. Waiting for location first
  /// drops the tap on a phone browser, so the camera never opens.
  Future<void> takeMemberPhoto(_GroupMember member, ImageSource source) async {
    final shot = await _pickPhoto(source);
    if (shot == null) return;
    final bytes = await shot.readAsBytes();
    final place = await _readPhotoPlace();
    setState(() {
      member.photo = 'data:image/jpeg;base64,${base64Encode(bytes)}';
      member.latitude = place?.latitude;
      member.longitude = place?.longitude;
      error = place == null ? 'Photograph saved. Allow location for this site so it can be stored with the photograph.' : '';
    });
  }

  Future<void> takePhoto(ImageSource source) async {
    final shot = await _pickPhoto(source);
    if (shot == null) return;
    final bytes = await shot.readAsBytes();
    final place = await _readPhotoPlace();
    setState(() {
      photoData = 'data:image/jpeg;base64,${base64Encode(bytes)}';
      latitude = place?.latitude;
      longitude = place?.longitude;
      error = place == null ? 'Photograph saved. Allow location for this site so it can be stored with the photograph.' : '';
    });
  }

  Future<XFile?> _pickPhoto(ImageSource source) async {
    try {
      return await ImagePicker().pickImage(source: source, imageQuality: 70, maxWidth: 1280);
    } catch (_) {
      if (mounted) setState(() => error = 'The photograph could not be opened. Try Take photograph again.');
      return null;
    }
  }

  Future<({double latitude, double longitude})?> _readPhotoPlace() async {
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) return null;
      final position = await Geolocator.getCurrentPosition();
      return (latitude: position.latitude, longitude: position.longitude);
    } catch (_) {
      return null;
    }
  }

  /// The web text field keeps the old letters unless it is cleared after the rebuild.
  void _clearIdTextAfterRebuild() {
    final token = ++idClearToken;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || token != idClearToken) return;
      proofNumber.value = TextEditingValue.empty;
      proofName.value = TextEditingValue.empty;
    });
  }

  void _keepTypedIdText() => idClearToken++;

  void _chooseProof(String type) {
    if (proofType == type) return;
    setState(() {
      proofType = type;
      idPreview = null;
      ocrConfidence = null;
      idEpoch++;
      note = '';
      error = '';
    });
    _clearIdTextAfterRebuild();
  }

  Future<void> uploadId(ImageSource source) async {
    final shot = await ImagePicker().pickImage(source: source, imageQuality: 80, maxWidth: 1600);
    if (shot == null) return;
    final bytes = await shot.readAsBytes();
    final selectedType = proofType;
    final documentType = switch (selectedType) {
      'PAN_CARD' => 'PAN',
      'VOTER_ID' => 'VOTER ID',
      _ => 'DRIVING LICENCE',
    };
    setState(() {
      idPreview = bytes;
      ocrConfidence = null;
      idEpoch++;
      reading = true;
      error = '';
      note = '';
    });
    _clearIdTextAfterRebuild();
    try {
      final path = widget.staff ? '/visitor-registrations/ocr' : '/public/ocr';
      final data = await widget.api.send(
        path,
        method: 'POST',
        timeout: const Duration(seconds: 70),
        body: {
          'documentType': documentType,
          'image': 'data:image/jpeg;base64,${base64Encode(bytes)}',
        },
      );
      if (data is! Map) {
        setState(() => error = 'The ID was uploaded, but the number could not be read. Type it in.');
        return;
      }
      if (!mounted || proofType != selectedType) return;
      final returned = '${data['idProofType'] ?? ''}';
      if (returned.isNotEmpty && returned != selectedType) {
        setState(() {
          error = 'The document type did not match the ID you selected. Type the number and name.';
          note = '';
        });
        return;
      }
      final number = '${data['idProofNumber'] ?? ''}'.trim();
      final nameOnId = '${data['name'] ?? ''}'.trim();
      if (proofNumber.text.trim().isEmpty && number.isNotEmpty) {
        _keepTypedIdText();
        proofNumber.text = number;
      }
      if (proofName.text.trim().isEmpty && nameOnId.isNotEmpty) {
        _keepTypedIdText();
        proofName.text = nameOnId;
      }
      final confidence = data['confidence'];
      final shown = confidence is num ? '$confidence' : '';
      setState(() {
        ocrConfidence = shown.isEmpty ? null : shown;
        if (proofNumber.text.isEmpty) {
          error = 'The ID was uploaded, but the number could not be read. Type it in.';
          note = '';
        } else {
          error = '';
          note = shown.isEmpty ? 'ID read. Check the number and name.' : 'ID read. Confidence $shown. Check the number and name.';
        }
      });
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => reading = false);
    }
  }

  bool get _foreignMobile => leadDial != '91';

  Future<void> sendOtp() async {
    if (_foreignMobile && !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(email.text.trim())) {
      setState(() {
        error = 'Enter the work email. The code is sent there, because an SMS cannot be sent to this number.';
        note = '';
      });
      return;
    }
    if (_foreignMobile && !mailReady) {
      setState(() {
        error = 'This number cannot receive an SMS, and email is not set up.';
        note = '';
      });
      return;
    }
    setState(() => busy = true);
    try {
      final data = await widget.api.send('/public/otp/send', method: 'POST', body: {
        'mobile': submitMobile(leadDial, mobile.text),
        if (_foreignMobile) 'email': email.text.trim(),
      });
      final channel = data is Map && data['channel'] == 'email' ? 'email' : 'sms';
      final wait = data is Map && data['resendAfterSeconds'] is num ? (data['resendAfterSeconds'] as num).round() : 30;
      otp.removeListener(_dropCodeProof);
      otp.clear();
      otp.addListener(_dropCodeProof);
      setState(() {
        mobileProof = null;
        otpChannel = channel;
        otpSent = true;
        error = '';
        note = '';
        _armResend(wait);
      });
    } catch (err) {
      setState(() {
        note = '';
        error = '$err';
      });
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> verifyOtp() async {
    final typed = otp.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(typed)) {
      setState(() {
        mobileProof = null;
        note = '';
        error = 'Enter the 6 digit code.';
      });
      return;
    }
    setState(() => busy = true);
    try {
      final data = await widget.api.send('/public/otp/verify', method: 'POST', body: {
        'mobile': submitMobile(leadDial, mobile.text),
        'otp': typed,
      });
      final proof = data is Map ? '${data['mobileProof'] ?? ''}' : '';
      setState(() {
        mobileProof = proof.isEmpty ? null : proof;
        error = proof.isEmpty ? 'The code was not accepted.' : '';
        note = '';
      });
    } catch (err) {
      setState(() {
        mobileProof = null;
        note = '';
        error = '$err';
      });
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> suggestFace() async {
    if (!face || photoData == null) {
      setState(() => error = 'Take a photograph, choose a location, and agree to face matching first.');
      return;
    }
    try {
      final data = await widget.api.send('/visitor-registrations/face-suggest', method: 'POST', body: {
        'photo': photoData,
        'locationId': locationId,
        'faceMatchConsent': true,
      });
      final suggestions = _list(data, 'suggestions').where((item) => item['autoCheckIn'] != true).toList();
      setState(() {
        error = '';
        faceSuggestions = suggestions;
        faceNote = data is Map && '${data['note'] ?? ''}'.isNotEmpty
            ? '${data['note']}'
            : 'Confirm a strong match before using those details. A face match does not check anyone in.';
      });
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  void useSuggestion(Map<String, dynamic> row) {
    if (row['canConfirm'] != true || row['band'] == 'weak') {
      setState(() => faceNote = 'A weak match cannot fill the form or check anyone in.');
      return;
    }
    setState(() {
      name.text = '${row['name'] ?? name.text}';
      if ('${row['mobile'] ?? ''}'.isNotEmpty) mobile.text = '${row['mobile']}';
      if ('${row['email'] ?? ''}'.isNotEmpty) email.text = '${row['email']}';
      if ('${row['personalEmail'] ?? ''}'.isNotEmpty) personalEmail.text = '${row['personalEmail']}';
      if ('${row['company'] ?? ''}'.isNotEmpty) company.text = '${row['company']}';
      faceNote = 'Details filled from the strong match. Check them before saving.';
    });
  }

  static final _email = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');

  /// What is still missing on the person card.
  String? detailsGap() {
    if (name.text.trim().isEmpty) return 'Enter the visitor name.';
    final leadMobile = mobileError(leadDial, mobile.text);
    if (leadMobile != null) return leadMobile;
    if (!widget.staff && (mobileProof == null || mobileProof!.isEmpty || !RegExp(r'^\d{6}$').hasMatch(otp.text.trim()))) {
      return _foreignMobile ? 'Match the email code before saving.' : 'Match the SMS code before saving.';
    }
    if (!_email.hasMatch(email.text.trim())) return 'Enter a valid work email.';
    if (!_email.hasMatch(personalEmail.text.trim())) return 'Enter a valid personal email.';
    if (company.text.trim().isEmpty) return 'Enter the company.';
    return null;
  }

  /// What is still missing on the photograph card.
  String? photoGap() {
    if (photoData == null) return 'Take a photograph.';
    if (latitude == null || longitude == null) return 'Allow location so it can be stored with the photograph.';
    return null;
  }

  /// What is still missing on the ID card. The photograph of the ID is required, not only the typed number.
  String? proofGap() {
    if (idPreview == null) return 'Photograph the ID or upload an ID photo.';
    if (looksLikeAadhaar(proofNumber.text)) return 'Aadhaar is not accepted. Use a Driving Licence, PAN Card, or Election Voter ID.';
    if (proofNumber.text.trim().length < 4) return 'Enter the ID proof number.';
    if (proofName.text.trim().isEmpty) return 'Enter the name on the ID proof.';
    return null;
  }

  /// What is still missing on the visit card, including extra visitors.
  String? visitGap() {
    if (purposeId == null || purposeId!.isEmpty) return 'Choose a purpose.';
    final selectedPurpose = purposes.where((item) => item['id'] == purposeId).firstOrNull;
    if (selectedPurpose?['isOther'] == true && customPurpose.text.trim().length < 2) return 'Enter the purpose.';
    if (hostId == null || hostId!.isEmpty) return 'Choose a host.';
    if (remarks.text.trim().isEmpty) return 'Enter the remarks.';
    if (signature == null || signature!.isEmpty) return 'Sign in the signature box.';
    if (!privacy) return 'Agree to the Privacy Notice & Terms and Conditions.';
    for (var i = 0; i < members.length; i++) {
      final member = members[i];
      final label = 'Visitor ${i + 2}';
      if (member.name.text.trim().isEmpty) return '$label: enter the name.';
      if (mobileError(member.dial, member.mobile.text) != null) return '$label: enter a valid mobile number.';
      if (!_email.hasMatch(member.email.text.trim())) return '$label: enter a valid email.';
      if (member.photo == null) return '$label: take a photograph.';
      if (member.latitude == null || member.longitude == null) return '$label: allow location for the photograph.';
      if (member.signature == null || member.signature!.isEmpty) return '$label: sign in the signature box.';
    }
    return null;
  }

  /// The first required field that is still empty, from the top of the form.
  String? fieldGap() => detailsGap() ?? photoGap() ?? proofGap() ?? visitGap();

  Future<void> save() async {
    if (looksLikeAadhaar(proofNumber.text)) {
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Aadhaar is not accepted'),
          content: const Text('Viman does not take Aadhaar. Use a Driving Licence, PAN Card, or Election Voter ID.'),
          actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('OK'))],
        ),
      );
      return;
    }
    final gap = fieldGap();
    if (gap != null) {
      setState(() => error = gap);
      return;
    }
    final date = '${visitDate.year.toString().padLeft(4, '0')}-${visitDate.month.toString().padLeft(2, '0')}-${visitDate.day.toString().padLeft(2, '0')}';
    final time = '${arrival.hour.toString().padLeft(2, '0')}:${arrival.minute.toString().padLeft(2, '0')}';
    final body = <String, dynamic>{
      'name': name.text.trim(),
      'mobile': submitMobile(leadDial, mobile.text),
      'email': email.text.trim(),
      'personalEmail': personalEmail.text.trim(),
      'company': company.text.trim(),
      'locationId': locationId,
      'purposeId': purposeId,
      'customPurpose': customPurpose.text.trim(),
      'hostEmployeeId': hostId,
      'visitorCount': 1 + members.length,
      if (members.isNotEmpty)
        'members': [
          for (final member in members)
            {
              'name': member.name.text.trim(),
              'mobile': submitMobile(member.dial, member.mobile.text),
              'email': member.email.text.trim(),
              'company': company.text.trim(),
              if (member.photo != null) 'photo': member.photo,
              if (member.photo != null) 'faceMatchConsent': member.face,
              if (member.latitude != null) 'photoLatitude': member.latitude,
              if (member.longitude != null) 'photoLongitude': member.longitude,
              if (member.signature != null) 'signature': member.signature,
            },
        ],
      'visitDate': date,
      'arrivalTime': time,
      'remarks': remarks.text.trim(),
      'photo': photoData,
      'photoLatitude': latitude,
      'photoLongitude': longitude,
      'privacyConsent': true,
      'faceMatchConsent': face,
      'idProofType': proofType,
      'idProofNumber': proofNumber.text.trim(),
      'idProofName': proofName.text.trim(),
      if (signature != null) 'signature': signature,
    };
    if (!widget.staff) {
      if (mobileProof == null || mobileProof!.isEmpty || !RegExp(r'^\d{6}$').hasMatch(otp.text.trim())) {
        setState(() => error = _foreignMobile ? 'Match the email code before saving.' : 'Match the SMS code before saving.');
        return;
      }
      body['mobileProof'] = mobileProof;
      body['otp'] = otp.text.trim();
    }
    if (!widget.staff && visitorProof != null) body['proof'] = visitorProof;
    setState(() => busy = true);
    try {
      final path = widget.staff ? '/visitor-registrations' : '/public/registrations';
      final data = await widget.api.send(path, method: 'POST', body: body);
      if (!mounted) return;
      final pass = data is Map ? data['pass'] : null;
      final extras = data is Map && data['members'] is List
          ? (data['members'] as List).whereType<Map>().map((member) => member['pass'] is Map ? Map<String, dynamic>.from(member['pass'] as Map) : <String, dynamic>{}).where((item) => item.isNotEmpty).toList()
          : <Map<String, dynamic>>[];
      final passes = <Map<String, dynamic>>[
        if (pass is Map) Map<String, dynamic>.from(pass),
        ...extras,
      ];
      if (passes.isNotEmpty && photoData != null) passes.first['photo'] = photoData;
      if (passes.isNotEmpty && signature != null) passes.first['signature'] = signature;
      for (var i = 0; i < members.length && i + 1 < passes.length; i++) {
        final shot = members[i].photo;
        if (shot != null) passes[i + 1]['photo'] = shot;
        final signed = members[i].signature;
        if (signed != null) passes[i + 1]['signature'] = signed;
      }
      final done = widget.onRegistered;
      if (done != null) {
        done(passes);
      } else if (mounted) {
        await Navigator.of(context).push(MaterialPageRoute(builder: (_) => PassScreen(pass: pass is Map ? pass : const {}, others: extras)));
      }
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  String? get saveHold => fieldGap();

  /// Field look for the registration form: soft fill, icon that turns teal on focus, tick when valid.
  InputDecoration regField(String label, IconData icon, {bool valid = false, String? hint}) {
    return InputDecoration(
      labelText: label,
      hintText: hint,
      prefixIcon: Icon(icon),
      suffixIcon: valid ? const ValidTick() : null,
    );
  }

  bool get _nameOk => name.text.trim().length > 1;
  bool get _mobileOk => mobileError(leadDial, mobile.text) == null;
  bool get _workOk => _email.hasMatch(email.text.trim());
  bool get _personalOk => _email.hasMatch(personalEmail.text.trim());
  bool get _companyOk => company.text.trim().isNotEmpty;
  bool get _photoOk => photoData != null && latitude != null && longitude != null;
  bool get _proofNumberOk => proofNumber.text.trim().length >= 4 && !looksLikeAadhaar(proofNumber.text);
  bool get _proofNameOk => proofName.text.trim().isNotEmpty;
  bool get _idPhotoOk => idPreview != null;

  double get _progress {
    final checks = [
      _nameOk, _mobileOk, _workOk, _personalOk, _companyOk, _photoOk, _idPhotoOk, _proofNumberOk, _proofNameOk,
      (purposeId ?? '').isNotEmpty, (hostId ?? '').isNotEmpty, remarks.text.trim().isNotEmpty, (signature ?? '').isNotEmpty, privacy,
    ];
    return checks.where((ok) => ok).length / checks.length;
  }

  List<Widget> _rise(List<Widget> items, int startMs) {
    return [
      for (var i = 0; i < items.length; i++) RegRise(delay: Duration(milliseconds: startMs + i * 90), child: items[i]),
    ];
  }

  Widget _dialMobile({
    required String dial,
    required ValueChanged<String> onDial,
    required TextEditingController number,
    required String label,
    bool valid = false,
  }) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 140,
          child: DropdownButtonFormField<String>(
            initialValue: dial,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Code', prefixIcon: Icon(Icons.public)),
            selectedItemBuilder: (context) => [
              for (final country in dialCountries)
                Align(alignment: Alignment.centerLeft, child: Text('+${country.dial}', overflow: TextOverflow.ellipsis)),
            ],
            items: [for (final country in dialCountries) DropdownMenuItem(value: country.dial, child: Text(country.label))],
            onChanged: (value) => onDial(value ?? '91'),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(child: TextField(controller: number, decoration: regField(label, Icons.phone_outlined, valid: valid), keyboardType: TextInputType.phone)),
      ],
    );
  }

  Widget _photoShot(String? data) {
    final bytes = photoBytesOf(data);
    if (bytes == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 8),
      child: Image.memory(bytes, height: 160, fit: BoxFit.contain),
    );
  }

  Widget _memberCard(int index) {
    final member = members[index];
    return RegCard(
      title: 'Visitor ${index + 2}',
      icon: Icons.person_add_alt_1_outlined,
      subtitle: 'Another person in this visit',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          TextField(controller: member.name, decoration: regField('Name', Icons.person_outline)),
          const SizedBox(height: 12),
          _dialMobile(
            dial: member.dial,
            onDial: (value) => setState(() => member.dial = value),
            number: member.mobile,
            label: 'Mobile',
          ),
          const SizedBox(height: 12),
          TextField(controller: member.email, decoration: regField('Email', Icons.mail_outline), keyboardType: TextInputType.emailAddress),
          _photoShot(member.photo),
          FilledButton(
            onPressed: () => takeMemberPhoto(member, ImageSource.camera),
            child: iconText(Icons.photo_camera_outlined, member.photo == null ? 'Take photograph' : 'Retake photograph'),
          ),
          if (member.latitude != null) locationCaptured(),
          SignaturePad(
            key: member.padKey,
            onChanged: (value) => setState(() => member.signature = value),
          ),
          CheckboxListTile(
            value: member.face,
            onChanged: (value) => setState(() => member.face = value ?? false),
            title: const Text('Optional face matching for this visitor'),
            controlAffinity: ListTileControlAffinity.leading,
            contentPadding: EdgeInsets.zero,
          ),
          Align(
            alignment: Alignment.centerLeft,
              child: TextButton.icon(
              onPressed: () {
                final member = members.removeAt(index);
                member.name.removeListener(_onFormChanged);
                member.mobile.removeListener(_onFormChanged);
                member.email.removeListener(_onFormChanged);
                member.dispose();
                setState(() {});
              },
              icon: const Icon(Icons.close),
              label: const Text('Remove'),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final selectedPurpose = purposes.where((item) => item['id'] == purposeId).firstOrNull;
    final person = <Widget>[
      RegCard(
        title: 'Person',
        icon: Icons.person_outline,
        subtitle: 'Who is visiting today?',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(controller: name, decoration: regField('Visitor name', Icons.person_outline, valid: _nameOk), textCapitalization: TextCapitalization.words),
            const SizedBox(height: 14),
            _dialMobile(
              dial: leadDial,
              onDial: (value) {
                _resendTimer?.cancel();
                otp.removeListener(_dropCodeProof);
                otp.clear();
                otp.addListener(_dropCodeProof);
                setState(() {
                  leadDial = value;
                  mobileProof = null;
                  otpChannel = '';
                  otpSent = false;
                  resendWait = 0;
                  note = '';
                });
              },
              number: mobile,
              label: 'Mobile number *',
              valid: _mobileOk,
            ),
            if (!widget.staff || otpRequired) ...[
              const SizedBox(height: 12),
              if (otpSent && (mobileProof == null || mobileProof!.isEmpty))
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                    otpChannel == 'email' ? 'Email is sent' : 'SMS is sent',
                    style: const TextStyle(color: Color(0xFF1F7A4D), fontWeight: FontWeight.w700),
                  ),
                ),
              Container(
                width: double.infinity,
                padding: (mobileProof ?? '').isNotEmpty ? const EdgeInsets.fromLTRB(12, 10, 12, 12) : EdgeInsets.zero,
                decoration: (mobileProof ?? '').isNotEmpty
                    ? BoxDecoration(
                        color: const Color(0xFFE8F6EE),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFF1F7A4D), width: 2),
                      )
                    : null,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if ((mobileProof ?? '').isNotEmpty)
                      const Padding(
                        padding: EdgeInsets.only(bottom: 6),
                        child: Text('Code matched', style: TextStyle(color: Color(0xFF1F7A4D), fontSize: 16, fontWeight: FontWeight.w700)),
                      ),
                    TextField(
                      controller: otp,
                      readOnly: (mobileProof ?? '').isNotEmpty,
                      decoration: regField(_foreignMobile ? 'Email code' : 'SMS code', _foreignMobile ? Icons.mail_outline : Icons.sms_outlined, valid: (mobileProof ?? '').isNotEmpty),
                      keyboardType: TextInputType.number,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              Text(
                _foreignMobile
                    ? 'An SMS cannot be sent to this number. The code is emailed to the work email, and only that code is accepted.'
                    : 'Only the 6 digit code from the SMS is accepted.',
                style: const TextStyle(color: muted),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  if (!otpSent) FilledButton(onPressed: busy ? null : sendOtp, child: iconText(Icons.send_outlined, 'Send')),
                  if (otpSent && (mobileProof == null || mobileProof!.isEmpty))
                    FilledButton(onPressed: busy ? null : verifyOtp, child: iconText(Icons.verified_outlined, 'Verify')),
                  if (otpSent)
                    OutlinedButton(
                      onPressed: busy || resendWait > 0 ? null : sendOtp,
                      child: Text(resendWait > 0 ? 'Resend in ${resendWait}s' : 'Resend'),
                    ),
                ],
              ),
            ],
            const SizedBox(height: 14),
            TextField(controller: email, decoration: regField('Work email', Icons.mail_outline, valid: _workOk), keyboardType: TextInputType.emailAddress),
            const SizedBox(height: 14),
            TextField(controller: personalEmail, decoration: regField('Personal email', Icons.alternate_email, valid: _personalOk), keyboardType: TextInputType.emailAddress),
            const SizedBox(height: 14),
            TextField(controller: company, decoration: regField('Company', Icons.business_outlined, valid: _companyOk), textCapitalization: TextCapitalization.words),
            const SizedBox(height: 16),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(color: const Color(0xFFEEF7F6), borderRadius: BorderRadius.circular(12)),
              child: const Row(
                children: [
                  Icon(Icons.lock_outline, size: 18, color: regTeal),
                  SizedBox(width: 10),
                  Expanded(child: Text('Your details are used only for this visit and building security.', style: TextStyle(fontSize: 13.5, color: Color(0xFF335357)))),
                ],
              ),
            ),
          ],
        ),
      ),
    ];
    final photograph = <Widget>[
      RegCard(
        title: 'Photograph',
        icon: Icons.photo_camera_outlined,
        subtitle: 'Look at the camera and smile',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            LayoutBuilder(
              builder: (context, constraints) {
                final avatar = PhotoAvatar(bytes: photoBytesOf(photoData));
                final buttons = Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    FilledButton(
                      onPressed: () => takePhoto(ImageSource.camera),
                      style: FilledButton.styleFrom(minimumSize: const Size(64, 52)),
                      child: iconText(Icons.photo_camera_outlined, photoData == null ? 'Take photograph' : 'Retake photograph'),
                    ),
                    if (widget.staff) ...[
                      const SizedBox(height: 10),
                      OutlinedButton(
                        onPressed: suggestFace,
                        style: OutlinedButton.styleFrom(minimumSize: const Size(64, 52)),
                        child: iconText(Icons.face_retouching_natural_outlined, 'Suggest a returning visitor'),
                      ),
                    ],
                  ],
                );
                if (constraints.maxWidth < 420) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [Center(child: avatar), const SizedBox(height: 16), buttons],
                  );
                }
                return Row(children: [avatar, const SizedBox(width: 24), Expanded(child: buttons)]);
              },
            ),
            if (latitude != null) locationCaptured(),
            if (faceNote.isNotEmpty) Text(faceNote, style: const TextStyle(color: muted)),
            for (final row in faceSuggestions)
              ListTile(
                title: Text('${row['name']} · ${row['registrationNo'] ?? ''}'),
                subtitle: Text('${row['band']} match'),
                leading: const Icon(Icons.person_outline, color: teal),
                onTap: () => useSuggestion(row),
              ),
          ],
        ),
      ),
    ];
    final idProof = <Widget>[
      RegCard(
        title: 'ID proof',
        icon: Icons.badge_outlined,
        subtitle: 'Required. Photograph one document and check the number',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
      for (final item in const [
        (type: 'DRIVING_LICENCE', label: 'Driving Licence', icon: Icons.directions_car_outlined),
        (type: 'PAN_CARD', label: 'PAN Card', icon: Icons.credit_card_outlined),
        (type: 'VOTER_ID', label: 'Voter ID', icon: Icons.how_to_vote_outlined),
      ]) ...[
        _ProofChoice(label: item.label, icon: item.icon, selected: proofType == item.type, onTap: () => _chooseProof(item.type)),
        if (item.type != 'VOTER_ID') const SizedBox(height: 8),
      ],
      const SizedBox(height: 12),
      TextField(
        key: ValueKey('id-number-$idEpoch'),
        controller: proofNumber,
        decoration: regField('ID proof number *', Icons.pin_outlined, valid: _proofNumberOk),
        textCapitalization: TextCapitalization.characters,
      ),
      const SizedBox(height: 14),
      TextField(key: ValueKey('id-name-$idEpoch'), controller: proofName, decoration: regField('Name on ID *', Icons.badge_outlined, valid: _proofNameOk)),
      const SizedBox(height: 8),
      const Text('Upload a photo of the Driving Licence, PAN Card, or Voter ID. The number and name are filled for you to check.', style: TextStyle(color: regMuted)),
      const SizedBox(height: 8),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          OutlinedButton(onPressed: reading ? null : () => uploadId(ImageSource.camera), child: iconText(Icons.photo_camera_outlined, 'Photograph the ID')),
          OutlinedButton(onPressed: reading ? null : () => uploadId(ImageSource.gallery), child: iconText(Icons.upload_file_outlined, 'Upload ID photo')),
        ],
      ),
      if (idPreview != null) Padding(padding: const EdgeInsets.only(top: 8), child: Image.memory(idPreview!, height: 120, fit: BoxFit.contain)),
      if (reading) const Padding(padding: EdgeInsets.only(top: 8), child: Text('Reading the ID…', style: TextStyle(color: regMuted))),
      if (!reading && ocrConfidence != null)
        Padding(padding: const EdgeInsets.only(top: 8), child: Text('Confidence $ocrConfidence', style: const TextStyle(color: regMuted))),
          ],
        ),
      ),
    ];
    final visit = <Widget>[
      RegCard(
        title: 'Purpose',
        icon: Icons.flag_outlined,
        subtitle: 'Why the visitor is coming',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
      if (purposes.isEmpty)
        const Text('Purposes are loading.', style: TextStyle(color: regMuted))
      else
        DropdownButtonFormField<String>(
          key: ValueKey('purpose-${purposeId ?? ''}'),
          initialValue: purposes.any((item) => '${item['id']}' == purposeId) ? purposeId : null,
          isExpanded: true,
          decoration: regField('Purpose', Icons.flag_outlined, valid: (purposeId ?? '').isNotEmpty),
          hint: const Text('Choose a purpose'),
          items: [
            for (final purpose in purposes)
              DropdownMenuItem(value: '${purpose['id']}', child: Text('${purpose['name']}')),
          ],
          onChanged: (value) => setState(() => purposeId = value),
        ),
      if (selectedPurpose?['isOther'] == true) ...[
        const SizedBox(height: 12),
        TextField(controller: customPurpose, decoration: regField('Your purpose', Icons.edit_outlined)),
      ],
      const SizedBox(height: 12),
      TextField(
        controller: hostQuery,
        decoration: regField('Host', Icons.person_search_outlined, hint: 'Name or employee code', valid: (hostId ?? '').isNotEmpty),
        onChanged: searchHosts,
      ),
      for (final host in hosts)
        ListTile(
          title: Text('${host['name']}'),
          subtitle: Text('${host['departmentName'] ?? ''}'),
          leading: const Icon(Icons.person_outline, color: teal),
          selected: hostId == host['id'],
          onTap: () => setState(() {
            hostId = '${host['id']}';
            hostQuery.text = '${host['name']}';
            hosts = [];
          }),
        ),
          ],
        ),
      ),
      RegCard(
        title: 'Arrival',
        icon: Icons.event_outlined,
        subtitle: 'When they arrive, and consent',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
      Row(
        children: [
          Expanded(
            child: OutlinedButton(
              onPressed: () async {
                final picked = await showDatePicker(context: context, firstDate: DateTime.now().subtract(const Duration(days: 1)), lastDate: DateTime.now().add(const Duration(days: 365)), initialDate: visitDate);
                if (picked != null) setState(() => visitDate = picked);
              },
              child: iconText(Icons.calendar_today_outlined, 'Date ${visitDate.day}-${visitDate.month}-${visitDate.year}'),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: OutlinedButton(
              onPressed: () async {
                final picked = await showTimePicker(context: context, initialTime: arrival);
                if (picked != null) setState(() => arrival = picked);
              },
              child: iconText(Icons.schedule_outlined, 'Time ${arrival.format(context)}'),
            ),
          ),
        ],
      ),
      const SizedBox(height: 12),
      TextField(controller: remarks, decoration: regField('Remarks', Icons.notes_outlined), maxLines: 3),
      const SizedBox(height: 12),
      SignaturePad(onChanged: (value) => setState(() => signature = value)),
      CheckboxListTile(
        value: face,
        onChanged: (value) => setState(() => face = value ?? false),
        title: const Text('I agree to optional face matching for returning visits at this location.'),
        controlAffinity: ListTileControlAffinity.leading,
      ),
      CheckboxListTile(
        value: privacy,
        onChanged: (value) => setState(() => privacy = value ?? false),
        title: const Text('I have read and agree to the Privacy Notice & Terms and Conditions. *'),
        controlAffinity: ListTileControlAffinity.leading,
      ),
      Align(
        alignment: Alignment.centerLeft,
        child: TextButton.icon(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PrivacyScreen())), icon: const Icon(Icons.privacy_tip_outlined), label: const Text('Read the privacy notice')),
      ),
          ],
        ),
      ),
      for (var i = 0; i < members.length; i++) _memberCard(i),
      OutlinedButton(
        style: OutlinedButton.styleFrom(
          backgroundColor: const Color(0xFFC5E4E8),
          foregroundColor: regTeal,
          side: const BorderSide(color: Color(0xFF7FB8C0)),
        ),
        onPressed: members.length >= 19
            ? null
            : () {
                final member = _GroupMember();
                member.name.addListener(_onFormChanged);
                member.mobile.addListener(_onFormChanged);
                member.email.addListener(_onFormChanged);
                setState(() => members.add(member));
              },
        child: iconText(Icons.person_add_alt_1_outlined, 'Add a visitor (${1 + members.length})'),
      ),
    ];
    final hold = saveHold;
    final hero = RegHero(
      title: widget.staff ? 'Register a visitor' : 'Welcome! Let’s get you checked in.',
      subtitle: 'Scroll through each card. The save button lights up when everything is ready.',
      progress: _progress,
    );
    return Theme(
      data: registerTheme(Theme.of(context)),
      child: RefexWash(
        child: Scaffold(
          backgroundColor: Colors.transparent,
          appBar: AppBar(
            automaticallyImplyLeading: false,
            leading: widget.onMenu == null
                ? null
                : BackButton(
                    onPressed: widget.onMenu,
                  ),
            backgroundColor: Colors.transparent,
            surfaceTintColor: Colors.transparent,
            foregroundColor: pastelText,
            scrolledUnderElevation: 0,
            titleSpacing: 8,
            title: Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [auroraMint, auroraTeal]),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(Icons.apartment, color: auroraInk, size: 22),
                ),
                const SizedBox(width: 12),
                Flexible(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text('Visitor check-in', overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: pastelText)),
                    ],
                  ),
                ),
              ],
            ),
            actions: [
              if (widget.onMenu != null && MediaQuery.sizeOf(context).width < 520)
                IconButton(onPressed: widget.onMenu, tooltip: 'Menu', icon: const Icon(Icons.menu)),
              if (widget.onMenu != null && MediaQuery.sizeOf(context).width >= 520)
                TextButton.icon(
                  onPressed: widget.onMenu,
                  style: TextButton.styleFrom(foregroundColor: pastelText, backgroundColor: const Color(0xC0FFFFFF)),
                  icon: const Icon(Icons.menu),
                  label: const Text('Menu'),
                ),
              const SizedBox(width: 12),
            ],
          ),
          body: ScrollConfiguration(
            behavior: ScrollConfiguration.of(context).copyWith(scrollbars: false),
            child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 840),
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                children: [
                  RegRise(child: hero),
                  const SizedBox(height: 20),
                  ..._rise([...person, ...photograph, ...idProof, ...visit], 80),
                  const SizedBox(height: 8),
                  Container(
                  margin: const EdgeInsets.fromLTRB(16, 4, 16, 12),
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(20),
                    boxShadow: const [BoxShadow(color: Color(0x400E5A5F), blurRadius: 40, offset: Offset(0, 16))],
                  ),
                  child: LayoutBuilder(
                    builder: (context, constraints) {
                      final waiting = hold;
                      final primary = ShimmerButton(
                        expand: true,
                        onPressed: busy || hold != null ? null : save,
                        icon: busy ? Icons.hourglass_top_outlined : Icons.save_outlined,
                        label: busy ? 'Saving…' : 'Save registration',
                      );
                      final reason = waiting == null
                          ? const Text('All set. You’re ready to save.', style: TextStyle(color: Color(0xFF1F7A4D), fontSize: 15, fontWeight: FontWeight.w600))
                          : Text(waiting, style: const TextStyle(color: Color(0xFFC81E3A), fontSize: 15, fontWeight: FontWeight.w600));
                      return Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (note.isNotEmpty)
                            Container(
                              width: double.infinity,
                              margin: const EdgeInsets.only(bottom: 8),
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                              decoration: BoxDecoration(
                                color: const Color(0xFFE8F6EE),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: const Color(0xFF1F7A4D)),
                              ),
                              child: Text(note, style: const TextStyle(color: Color(0xFF1F7A4D), fontSize: 16, fontWeight: FontWeight.w600)),
                            ),
                          if (error.isNotEmpty && error != waiting)
                            Container(
                              width: double.infinity,
                              margin: const EdgeInsets.only(bottom: 8),
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFFF1F3),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: const Color(0xFFE5304A)),
                              ),
                              child: Text(error, style: const TextStyle(color: Color(0xFFE5304A), fontSize: 16, fontWeight: FontWeight.w600)),
                            ),
                          if (constraints.maxWidth < 560) ...[
                            AnimatedSwitcher(duration: const Duration(milliseconds: 250), child: KeyedSubtree(key: ValueKey(waiting ?? 'ready'), child: Align(alignment: Alignment.centerLeft, child: reason))),
                            const SizedBox(height: 8),
                            primary,
                          ] else
                            Row(children: [
                              Expanded(child: AnimatedSwitcher(duration: const Duration(milliseconds: 250), child: KeyedSubtree(key: ValueKey(waiting ?? 'ready'), child: Align(alignment: Alignment.centerLeft, child: reason)))),
                              const SizedBox(width: 12),
                              SizedBox(width: 280, child: primary),
                            ]),
                        ],
                      );
                    },
                  ),
                ),
                ],
              ),
            ),
            ),
          ),
        ),
      ),
    );
  }
}

class PrivacyScreen extends StatelessWidget {
  const PrivacyScreen({super.key});

  @override
  Widget build(BuildContext context) {
    const sections = [
      ('What we collect', 'When you register a visit, Viman collects your name, mobile number, email address, company, photograph, visit date and time, purpose of visit, host details, and the location you are visiting.'),
      ('Why we collect it', 'This information is used for visitor registration, identification at the premises, communication with you and your host, and premises security. A visitor pass and check-in record are created from these details.'),
      ('How it is used and shared', 'Your details are shown to authorised reception and security staff at the location you visit, and may be emailed to your host and the Front Desk. A one-time code may be sent by SMS to an Indian mobile number, or by email when the number cannot receive an SMS. Visitor photographs are stored for identification on the visit.'),
      ('Face matching', 'Face matching is optional and separate from the consent above. If you agree, Viman computes a numeric description of your visitor photograph and stores it with that registration. It is used only to suggest a returning visitor to reception at the same location within the retention period (90 days, unless the site sets a shorter period). Staff confirm the suggestion. A weak match is never used to check you in, and a face match never checks you in by itself. The description is encrypted, is not written into activity logs, is not linked to Aadhaar, and is not used as a watchlist. When the retention period ends, the description is deleted. You can withhold this consent and still register.'),
      ('Your consent', 'By ticking the consent box on the registration form, you confirm that you have read this notice and agree to the collection and processing of your personal information for the purposes above.'),
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('Privacy notice')),
      body: RefexWash(
        child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Text('Privacy Notice & Terms and Conditions', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: ink)),
          const SizedBox(height: 8),
          const Text('Visitor registration for Refex One premises.', style: TextStyle(color: muted)),
          for (final section in sections)
            DeskCard(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(section.$1, style: const TextStyle(fontWeight: FontWeight.w700, color: ink)),
              const SizedBox(height: 8),
              Text(section.$2),
            ])),
        ],
        ),
      ),
    );
  }
}

class PassScreen extends StatelessWidget {
  const PassScreen({super.key, required this.pass, this.others = const []});
  final Map pass;
  final List<Map<String, dynamic>> others;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Visitor pass')),
      body: RefexWash(
        child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          _PassCard(pass: pass),
          for (final extra in others) _PassCard(pass: extra),
          FilledButton(
            onPressed: () => printVisitorPasses([
              pass,
              ...others,
            ]),
            child: iconText(Icons.print_outlined, others.isEmpty ? 'Print' : 'Print all ${1 + others.length}'),
          ),
          const SizedBox(height: 8),
          OutlinedButton(onPressed: () => Navigator.of(context).popUntil((route) => route.isFirst), child: iconText(Icons.check, 'Done')),
        ],
        ),
      ),
    );
  }
}

class _PassCard extends StatelessWidget {
  const _PassCard({required this.pass});
  final Map pass;

  @override
  Widget build(BuildContext context) {
    final photo = photoBytesOfPass(pass);
    final signed = signatureBytesOfPass(pass);
    return DeskCard(
      child: Column(
        children: [
          const RefexLogo(width: 160),
          const SizedBox(height: 12),
          const Text('VISITOR PASS', style: TextStyle(letterSpacing: 1.2, fontWeight: FontWeight.w700, color: teal)),
          if (photo != null) ...[
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.memory(photo, width: 130, height: 150, fit: BoxFit.cover),
            ),
          ],
          const SizedBox(height: 8),
          Text('${pass['name'] ?? ''}', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: ink)),
          Text('Visitor ID: ${pass['registrationNo'] ?? ''}', style: const TextStyle(color: muted)),
          const SizedBox(height: 12),
          Text('${pass['company'] ?? ''}'),
          Text('${pass['purpose'] ?? ''}'),
          Text('${pass['hostName'] ?? ''} · ${pass['departmentName'] ?? ''}'),
          Text('${pass['visitDate'] ?? ''} · ${pass['locationName'] ?? ''}'),
          if (signed != null) ...[
            const SizedBox(height: 12),
            const Text('Signature', style: TextStyle(color: muted)),
            Image.memory(signed, height: 56),
          ],
        ],
      ),
    );
  }
}

class _GroupMember {
  final name = TextEditingController();
  final mobile = TextEditingController();
  final email = TextEditingController();
  String dial = '91';
  String? photo;
  double? latitude;
  double? longitude;
  var face = false;
  String? signature;
  final padKey = UniqueKey();

  void dispose() {
    name.dispose();
    mobile.dispose();
    email.dispose();
  }
}

const sectionLabel = TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 0.6, color: muted);

Widget sectionHeading(String text, IconData icon, {String? subtitle}) {
  return Row(
    crossAxisAlignment: CrossAxisAlignment.center,
    children: [
      Container(
        width: 36,
        height: 36,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: teal, borderRadius: BorderRadius.circular(10)),
        child: Icon(icon, size: 18, color: Colors.white),
      ),
      const SizedBox(width: 10),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(text, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: ink)),
            if (subtitle != null) Text(subtitle, style: const TextStyle(fontSize: 12, color: muted)),
          ],
        ),
      ),
    ],
  );
}

class _ProofChoice extends StatelessWidget {
  const _ProofChoice({required this.label, required this.icon, required this.selected, required this.onTap});

  final String label;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return AnimatedContainer(
      duration: const Duration(milliseconds: 280),
      curve: Curves.easeOutCubic,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        color: selected ? null : Colors.white,
        gradient: selected
            ? const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF1A9AAB), regTeal, Color(0xFF0A4F5C)])
            : null,
        border: Border.all(color: selected ? Colors.transparent : const Color(0xFFD3E2E4), width: 1.5),
        boxShadow: selected ? const [BoxShadow(color: Color(0x660E7C80), blurRadius: 24, offset: Offset(0, 10))] : const [],
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 14, 12),
            child: Row(
              children: [
                AnimatedContainer(
                  duration: const Duration(milliseconds: 280),
                  width: 42,
                  height: 42,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: selected ? const Color(0x2EFFFFFF) : const Color(0xFFE6F2F2),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(icon, color: selected ? Colors.white : regTeal),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(
                    label,
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: selected ? Colors.white : regInk),
                  ),
                ),
                AnimatedSwitcher(
                  duration: const Duration(milliseconds: 300),
                  transitionBuilder: (child, anim) => ScaleTransition(scale: CurvedAnimation(parent: anim, curve: Curves.elasticOut), child: child),
                  child: selected
                      ? const Icon(Icons.check_circle, key: ValueKey('on'), color: Colors.white)
                      : const SizedBox(key: ValueKey('off'), width: 24, height: 24),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

const regBg = Color(0xFFFFFFFF);
const regTeal = Color(0xFF0E7C80);
const regTealDeep = Color(0xFF0B5361);
const regInk = Color(0xFF0F1B2D);
const regMuted = Color(0xFF6B7684);
const regLine = Color(0xFFE3EAEF);

ThemeData registerTheme(ThemeData base) {
  return base.copyWith(
    scaffoldBackgroundColor: regBg,
    colorScheme: base.colorScheme.copyWith(primary: regTeal, surface: Colors.white),
    appBarTheme: const AppBarTheme(backgroundColor: Colors.white, foregroundColor: regInk, elevation: 0),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: regTeal)),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: const Color(0xFFF6FAFA),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 18),
      labelStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: Color(0xFF4F6B70)),
      floatingLabelStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 0.3, color: regTeal),
      hintStyle: const TextStyle(color: regMuted),
      prefixIconColor: WidgetStateColor.resolveWith((states) => states.contains(WidgetState.focused) ? regTeal : const Color(0xFF6F8B8F)),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFD3E2E4), width: 1.5)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFD3E2E4), width: 1.5)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: regTeal, width: 2)),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: regTeal,
        foregroundColor: Colors.white,
        minimumSize: const Size(64, 48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: regTeal,
        side: const BorderSide(color: Color(0xFFA9DBE2)),
        minimumSize: const Size(64, 44),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
    checkboxTheme: CheckboxThemeData(
      fillColor: WidgetStateProperty.resolveWith((states) => states.contains(WidgetState.selected) ? regTeal : null),
    ),
  );
}

class RegCard extends StatelessWidget {
  const RegCard({super.key, required this.title, required this.icon, required this.child, this.subtitle});

  final String title;
  final String? subtitle;
  final IconData icon;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 16),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: const Color(0xE6FFFFFF)),
        boxShadow: const [BoxShadow(color: Color(0x610E5A5F), blurRadius: 50, offset: Offset(0, 22))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: double.infinity,
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 4),
            child: Row(
              children: [
                Container(
                  width: 52,
                  height: 52,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF14A3A0), Color(0xFF0A4F5C)]),
                    borderRadius: BorderRadius.circular(16),
                    boxShadow: const [BoxShadow(color: Color(0x590D5F6E), blurRadius: 12, offset: Offset(0, 6))],
                  ),
                  child: Icon(icon, color: Colors.white, size: 25),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w700, color: regInk, letterSpacing: -0.3)),
                      if (subtitle != null) ...[
                        const SizedBox(height: 2),
                        Text(subtitle!, style: const TextStyle(fontSize: 14.5, color: Color(0xFF4F6B70))),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
          Padding(padding: const EdgeInsets.fromLTRB(20, 16, 20, 22), child: child),
        ],
      ),
    );
  }
}

Widget locationCaptured() {
  return const Padding(
    padding: EdgeInsets.only(top: 8),
    child: Row(
      children: [
        Icon(Icons.location_on_outlined, size: 18, color: muted),
        SizedBox(width: 6),
        Text('Location captured', style: TextStyle(color: muted)),
      ],
    ),
  );
}

Uint8List? photoBytesOf(String? data) {
  if (data == null || !data.contains(',')) return null;
  try {
    return base64Decode(data.substring(data.indexOf(',') + 1));
  } catch (_) {
    return null;
  }
}

List<Map<String, dynamic>> _list(dynamic data, String key) {
  if (data is Map && data[key] is List) {
    return (data[key] as List).whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
  }
  if (data is List) return data.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
  return [];
}
