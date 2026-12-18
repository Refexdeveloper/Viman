import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'api.dart';
import 'desk_admin.dart';
import 'pass_print.dart';
import 'desk_motion.dart';
import 'period_picker.dart';
import 'theme.dart';
import 'visitor_app.dart';

/// Adds the stored photograph, when there is one, before the pass is printed.
Future<Map<String, dynamic>> passWithPhoto(VimanApi api, Map data, String id) async {
  final pass = Map<String, dynamic>.from(data);
  final shot = await api.bytes('/visitor-registrations/$id/photo');
  if (shot != null) pass['photoBytes'] = shot;
  final signature = await api.bytes('/visitor-registrations/$id/signature');
  if (signature != null) pass['signatureBytes'] = signature;
  return pass;
}

/// Bumped when a new registration arrives so the visitors list reloads.
final deskArrivals = ValueNotifier<int>(0);

/// The location stored on the signed-in account. Towers accounts stay on Towers.
Map<String, dynamic>? deskSite(Map<String, dynamic> session) {
  final user = session['user'];
  if (user is Map && user['location'] is Map) {
    final location = Map<String, dynamic>.from(user['location'] as Map);
    if ('${location['id'] ?? ''}'.trim().isNotEmpty) return location;
  }
  final locations = session['locations'];
  if (locations is List && locations.length == 1 && locations.first is Map) {
    final location = Map<String, dynamic>.from(locations.first as Map);
    if ('${location['id'] ?? ''}'.trim().isNotEmpty) return location;
  }
  return null;
}

IconData deskIcon(String label) {
  switch (label) {
    case 'Dashboard':
      return Icons.space_dashboard_outlined;
    case 'Visitors':
      return Icons.badge_outlined;
    case 'Registration QR':
      return Icons.qr_code_2_outlined;
    case 'On site':
      return Icons.meeting_room_outlined;
    case 'Employees':
      return Icons.groups_outlined;
    case 'Reports':
      return Icons.assessment_outlined;
    case 'Purposes':
      return Icons.flag_outlined;
    case 'Users':
      return Icons.person_outline;
    case 'Roles':
      return Icons.admin_panel_settings_outlined;
    case 'Settings':
      return Icons.settings_outlined;
    default:
      return Icons.circle_outlined;
  }
}

class _PhoneTabs extends StatelessWidget {
  const _PhoneTabs({required this.items, required this.index, required this.onSelected});
  final List<({String label, Widget page})> items;
  final int index;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      elevation: 8,
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 64,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 4),
            children: [
              for (var i = 0; i < items.length; i++)
                InkWell(
                  onTap: () => onSelected(i),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(deskIcon(items[i].label), color: index == i ? teal : muted),
                        const SizedBox(height: 4),
                        Text(
                          items[i].label,
                          style: TextStyle(fontSize: 12, fontWeight: index == i ? FontWeight.w700 : FontWeight.w500, color: index == i ? teal : muted),
                        ),
                      ],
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

String deskStatus(Map<String, dynamic> row) {
  if (row['printed'] == true || row['passPrinted'] == true) return 'Printed';
  final printedAt = '${row['printedAt'] ?? ''}'.trim();
  if (printedAt.isNotEmpty && printedAt != 'null') return 'Printed';
  switch ('${row['status'] ?? ''}'.toUpperCase()) {
    case 'CHECKED_IN':
      return 'On site';
    case 'CHECKED_OUT':
      return 'Checked out';
    case 'OPEN':
      return 'Waiting';
    case '':
    case 'NULL':
      return '';
    default:
      return '${row['status']}';
  }
}

class StaffApp extends StatefulWidget {
  const StaffApp({super.key, required this.api, required this.session});
  final VimanApi api;
  final Map<String, dynamic> session;

  @override
  State<StaffApp> createState() => _StaffAppState();
}

class _StaffAppState extends State<StaffApp> {
  @override
  Widget build(BuildContext context) {
    return StaffShell(
      api: widget.api,
      me: widget.session,
      site: deskSite(widget.session),
      onSignOut: () async {
        final nav = Navigator.of(context);
        await widget.api.signOut();
        nav.pop();
      },
    );
  }
}

class StaffSignIn extends StatefulWidget {
  const StaffSignIn({super.key, required this.api, required this.onSignedIn});
  final VimanApi api;
  final ValueChanged<Map<String, dynamic>> onSignedIn;

  @override
  State<StaffSignIn> createState() => _StaffSignInState();
}

class _StaffSignInState extends State<StaffSignIn> {
  final email = TextEditingController();
  final password = TextEditingController();
  var error = '';
  var busy = false;

  @override
  void dispose() {
    email.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      if (deployedWeb) {
        widget.api.base = pageOrigin();
      } else if (widget.api.base.trim().isEmpty) {
        final defined = compileTimeApiBase();
        if (defined == null) throw ApiException('The desk could not be reached.');
        widget.api.base = defined;
      }
      await widget.api.send('/auth/login', method: 'POST', body: {'email': email.text.trim(), 'password': password.text});
      final data = await widget.api.send('/auth/me');
      if (data is! Map || data['user'] is! Map) {
        throw ApiException('Signed in, but the desk session was not kept.');
      }
      widget.onSignedIn(Map<String, dynamic>.from(data));
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Desk sign in')),
      body: RefexWash(
        child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          DeskFadeUp(
            child: DeskCard(
            child: Column(
              children: [
                const RefexLogo(),
                const SizedBox(height: 16),
                TextField(controller: email, decoration: labeledField('EMAIL', Icons.mail_outline), keyboardType: TextInputType.emailAddress),
                const SizedBox(height: 12),
                TextField(controller: password, decoration: labeledField('PASSWORD', Icons.lock_outline), obscureText: true),
                if (error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error, style: const TextStyle(color: Color(0xFFE5304A)))),
                const SizedBox(height: 16),
                FilledButton(onPressed: busy ? null : submit, child: iconText(Icons.login, busy ? 'Signing in…' : 'Sign in')),
              ],
            ),
          ),
          ),
        ],
        ),
      ),
    );
  }
}

class StaffShell extends StatefulWidget {
  const StaffShell({super.key, required this.api, required this.me, required this.site, required this.onSignOut});
  final VimanApi api;
  final Map<String, dynamic> me;
  final Map<String, dynamic>? site;
  final VoidCallback onSignOut;

  @override
  State<StaffShell> createState() => _StaffShellState();
}

class _StaffShellState extends State<StaffShell> {
  var index = 0;
  var railOpen = false;
  Timer? _watch;
  final _seen = <String>{};
  var _primed = false;
  var _showing = false;

  @override
  void initState() {
    super.initState();
    if (allows(widget.me, 'visitors.view') || allows(widget.me, 'visitors.create')) {
      _watch = Timer.periodic(const Duration(seconds: 8), (_) => _watchArrivals());
      _watchArrivals();
    }
  }

  @override
  void dispose() {
    _watch?.cancel();
    super.dispose();
  }

  Future<void> _watchArrivals() async {
    if (!mounted || _showing) return;
    try {
      final data = await widget.api.send('/visitor-registrations', query: {
        if (locationIdOf(widget.site) != null) 'locationId': locationIdOf(widget.site)!,
      });
      final rows = data is Map && data['registrations'] is List
          ? (data['registrations'] as List).whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList()
          : <Map<String, dynamic>>[];
      if (!_primed) {
        _seen.addAll(rows.map((row) => '${row['id']}'));
        _primed = true;
        return;
      }
      final fresh = rows.where((row) => !_seen.contains('${row['id']}')).toList();
      for (final row in rows) {
        _seen.add('${row['id']}');
      }
      if (fresh.isEmpty || !mounted) return;
      deskArrivals.value++;
      _showing = true;
      for (final row in fresh) {
        if (!mounted) break;
        await showDialog<void>(
          context: context,
          builder: (dialogContext) => AlertDialog(
            title: Text('New visitor at ${row['locationName'] ?? 'reception'}'),
            content: Text('${row['name']} · ${row['registrationNo']}\n${row['company'] ?? ''}\nHost: ${row['hostName'] ?? ''}\n${row['visitDate'] ?? ''} ${row['arrivalTime'] ?? ''}'),
            actions: [
              TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Close')),
              if (allows(widget.me, 'visitors.create'))
                FilledButton(
                  onPressed: () async {
                    Navigator.pop(dialogContext);
                    await _printRow(row);
                  },
                  child: const Text('Print'),
                ),
            ],
          ),
        );
      }
    } catch (_) {
      // One missed poll should not sign the desk out.
    } finally {
      _showing = false;
    }
  }

  Future<void> _printRow(Map<String, dynamic> row) async {
    try {
      final data = await widget.api.send('/visitor-registrations/${row['id']}/pass', method: 'POST');
      if (data is Map) await printVisitorPass(await passWithPhoto(widget.api, data, '${row['id']}'));
    } catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$err')));
    }
  }

  List<({String label, Widget page})> get pages {
    final me = widget.me;
    final items = <({String label, Widget page})>[
      (label: 'Dashboard', page: DashboardPage(api: widget.api, me: widget.me, site: widget.site)),
    ];
    if (allows(me, 'visitors.view') || allows(me, 'visitors.create')) {
      items.add((label: 'Visitors', page: VisitorsPage(api: widget.api, site: widget.site, showRegister: !isReception(me))));
    }
    if (allows(me, 'visitors.create')) {
      items.add((label: 'Registration QR', page: RegistrationQrPage(api: widget.api, site: widget.site)));
    }
    if (allows(me, 'visitors.checkin')) items.add((label: 'On site', page: OnSitePage(api: widget.api, site: widget.site)));
    if (allows(me, 'employees.view')) items.add((label: 'Employees', page: EmployeesPage(api: widget.api, site: widget.site)));
    if (allows(me, 'reports.view')) items.add((label: 'Reports', page: ReportsPage(api: widget.api, me: me, site: widget.site)));
    if (allows(me, 'purposes.view')) items.add((label: 'Purposes', page: PurposesPage(api: widget.api, me: me)));
    if (allows(me, 'users.view')) items.add((label: 'Users', page: UsersPage(api: widget.api, me: me)));
    if (allows(me, 'roles.view')) items.add((label: 'Roles', page: RolesPage(api: widget.api, me: me)));
    if (allows(me, 'settings.view')) items.add((label: 'Settings', page: SettingsPage(api: widget.api, me: me)));
    return items;
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 900;
    final items = pages;
    if (index >= items.length) index = 0;
    final body = RefexWash(child: DeskFadeUp(key: ValueKey(items[index].label), child: items[index].page));
    if (!wide) {
      return Scaffold(
        backgroundColor: Colors.transparent,
        appBar: AppBar(title: Text(items[index].label), actions: [TextButton(onPressed: widget.onSignOut, child: const Text('Sign out'))]),
        drawer: Drawer(
          backgroundColor: const Color(0xFF0B5361),
          child: ListView(
            children: [
              const DrawerHeader(
                decoration: BoxDecoration(color: Color(0xFF0A4C59)),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Text('Viman', style: TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w800)),
                ),
              ),
              for (var i = 0; i < items.length; i++)
                ListTile(
                  leading: Icon(deskIcon(items[i].label), color: index == i ? teal : Colors.white),
                  title: Text(items[i].label, style: TextStyle(color: index == i ? teal : Colors.white, fontWeight: index == i ? FontWeight.w700 : FontWeight.w500)),
                  selected: index == i,
                  selectedTileColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  onTap: () { setState(() => index = i); Navigator.pop(context); },
                ),
            ],
          ),
        ),
        bottomNavigationBar: _PhoneTabs(
          items: items,
          index: index,
          onSelected: (value) => setState(() => index = value),
        ),
        body: body,
      );
    }
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Row(
        children: [
          MouseRegion(
            onEnter: (_) => setState(() => railOpen = true),
            onExit: (_) => setState(() => railOpen = false),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 260),
              curve: Curves.easeOutCubic,
              width: railOpen ? 228 : 76,
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0xFF0E5B69), Color(0xFF0B5361), Color(0xFF0A4C59)],
                  stops: [0, 0.55, 1],
                ),
              ),
              child: Column(
                children: [
                  Padding(
                    padding: EdgeInsets.fromLTRB(railOpen ? 16 : 8, 20, railOpen ? 16 : 8, 14),
                    child: SizedBox(
                      width: double.infinity,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: railOpen ? Alignment.centerLeft : Alignment.center,
                        child: const Text('Viman', style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800)),
                      ),
                    ),
                  ),
                  Expanded(
                    child: ListView(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      children: [
                        for (var i = 0; i < items.length; i++)
                          _RailButton(
                            icon: deskIcon(items[i].label),
                            label: items[i].label,
                            selected: index == i,
                            expanded: railOpen,
                            onTap: () => setState(() => index = i),
                          ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(8, 4, 8, 12),
                    child: _RailButton(
                      icon: Icons.logout,
                      label: 'Sign out',
                      selected: false,
                      expanded: railOpen,
                      onTap: widget.onSignOut,
                    ),
                  ),
                ],
              ),
            ),
          ),
          Expanded(child: body),
        ],
      ),
    );
  }
}

class _RailButton extends StatelessWidget {
  const _RailButton({required this.icon, required this.label, required this.selected, required this.expanded, required this.onTap});
  final IconData icon;
  final String label;
  final bool selected;
  final bool expanded;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = selected ? teal : Colors.white;
    return Semantics(
      button: true,
      label: label,
      child: Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Material(
        color: selected ? Colors.white : Colors.transparent,
        borderRadius: BorderRadius.circular(12),
          child: InkWell(
          borderRadius: BorderRadius.circular(12),
          splashColor: const Color(0x33FFFFFF),
          onTap: onTap,
          child: SizedBox(
            height: 44,
            child: Row(
              mainAxisAlignment: expanded ? MainAxisAlignment.start : MainAxisAlignment.center,
              children: [
                if (expanded) const SizedBox(width: 12),
                Icon(icon, size: 20, color: color),
                if (expanded) ...[
                  const SizedBox(width: 12),
                  Flexible(
                    child: Text(
                      label,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: color, fontWeight: selected ? FontWeight.w700 : FontWeight.w500),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    ),
    );
  }
}

class DashboardPage extends StatefulWidget {
  const DashboardPage({super.key, required this.api, required this.me, required this.site});
  final VimanApi api;
  final Map<String, dynamic> me;
  final Map<String, dynamic>? site;
  @override
  State<DashboardPage> createState() => _DashboardPageState();
}

class _DashboardPageState extends State<DashboardPage> {
  var focus = 'visitors';
  final visitSearch = TextEditingController();
  DeskPeriod period = DeskPeriod.currentFinancialYear();
  final pulses = <String, int>{};
  final tableKey = GlobalKey();
  var selectToken = 0;
  Map<String, dynamic> stats = {};
  List<Map<String, dynamic>> visits = [];
  final cardKeys = <String, GlobalKey>{
    'visitors': GlobalKey(),
    'expected': GlobalKey(),
    'onSite': GlobalKey(),
    'checkedOut': GlobalKey(),
  };

  void _select(_Insight card, {bool fromCard = false}) {
    final token = ++selectToken;
    void showTab() {
      if (!mounted || token != selectToken) return;
      setState(() => focus = card.group);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || token != selectToken) return;
        final table = tableKey.currentContext;
        if (table != null) {
          Scrollable.ensureVisible(table, duration: const Duration(milliseconds: 450), curve: Curves.easeOutCubic, alignment: 0.08);
        }
      });
    }

    if (!fromCard) {
      showTab();
      return;
    }

    setState(() => pulses[card.group] = (pulses[card.group] ?? 0) + 1);
    final ctx = cardKeys[card.group]?.currentContext;
    final box = ctx?.findRenderObject() as RenderBox?;
    if (ctx != null && box != null && box.hasSize) {
      _DeskFx.play(ctx, box, card.kind, 'Showing ${card.label.toLowerCase()}', onDone: showTab);
    } else {
      showTab();
    }
  }

  @override
  void dispose() {
    visitSearch.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  int _count(String group) {
    final key = switch (group) {
      'expected' => 'expected',
      'onSite' => 'onSite',
      'checkedOut' => 'checkedOut',
      _ => 'today',
    };
    return int.tryParse('${stats[key]}') ?? 0;
  }

  Future<void> _load() async {
    try {
      final data = await widget.api.send('/dashboard', query: {
        'from': period.fromIso,
        'to': period.toIso,
        if (locationIdOf(widget.site) != null) 'locationId': locationIdOf(widget.site)!,
      });
      if (!mounted || data is! Map) return;
      final rows = data['visits'] is List ? data['visits'] as List : const [];
      setState(() {
        stats = Map<String, dynamic>.from(data);
        visits = rows.whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList();
      });
    } catch (_) {}
  }

  void _applyPeriod(DeskPeriod next) {
    setState(() => period = next);
    _load();
  }

  String get _greeting {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  @override
  Widget build(BuildContext context) {
    final cards = [
      _Insight('visitors', 'Visitors', 'All visits in this period', _FxKind.stack, const Color(0xFF2CC4D4), const Color(0xFF0F6B7A), const Color(0xFFE6F6F8), Icons.description_outlined, false),
      _Insight('expected', 'Scheduled visitors', 'Not checked in yet', _FxKind.clock, const Color(0xFF6F9BFF), const Color(0xFF2F5BEA), const Color(0xFFEEF3FF), Icons.schedule, true),
      _Insight('onSite', 'On site', 'Checked in now', _FxKind.burst, const Color(0xFF34D9A0), const Color(0xFF0C9F68), const Color(0xFFE7F9F1), Icons.verified_outlined, false),
      _Insight('checkedOut', 'Checked out', 'Left during this period', _FxKind.leave, const Color(0xFFFF7B8A), const Color(0xFFE5304A), const Color(0xFFFFF0F2), Icons.logout, false),
    ];
    final user = widget.me['user'] is Map ? Map<String, dynamic>.from(widget.me['user'] as Map) : <String, dynamic>{};
    final name = '${user['name'] ?? ''}'.trim();
    final role = '${user['role'] ?? 'Staff'}'.trim();
    final shortcuts = [
      ('Today', DeskPeriod.today()),
      ('This month', DeskPeriod.monthToDate()),
      ('This quarter', DeskPeriod.quarterToDate()),
      ('This FY', DeskPeriod.currentFinancialYear()),
    ];
    return RefexWash(
      child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        DeskFadeUp(
          delay: Duration.zero,
          child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const RefexLogo(width: 148),
              const SizedBox(height: 12),
              Wrap(
            spacing: 16,
            runSpacing: 12,
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text('$_greeting,', style: const TextStyle(fontSize: 16, color: Color(0xFF334155))),
                      const SizedBox(width: 6),
                      const Icon(Icons.waving_hand, size: 18, color: Color(0xFFF5B942)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(name.isEmpty ? 'Visitor desk' : name, style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800, color: ink, height: 1.1)),
                  const SizedBox(height: 4),
                  Text(widget.site == null ? 'All locations · $role' : role, style: const TextStyle(color: Color(0xFF64748B), fontSize: 13)),
                ],
              ),
              DeskPeriodField(value: period, onChanged: _applyPeriod),
            ],
              ),
            ],
          ),
        ),
        ),
        const SizedBox(height: 16),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final choice in shortcuts)
              ChoiceChip(
                label: Text(choice.$1, style: const TextStyle(color: ink, fontWeight: FontWeight.w600)),
                selected: period.label == choice.$2.label,
                onSelected: (_) => _applyPeriod(choice.$2),
                color: const WidgetStatePropertyAll(Colors.white),
                backgroundColor: Colors.white,
                selectedColor: Colors.white,
                checkmarkColor: ink,
                side: BorderSide(color: period.label == choice.$2.label ? ink : const Color(0xFFE3EAEF)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
          ],
        ),
        const SizedBox(height: 18),
        LayoutBuilder(
          builder: (context, constraints) {
            final columns = constraints.maxWidth >= 1100 ? 4 : constraints.maxWidth >= 700 ? 2 : 1;
            final width = (constraints.maxWidth - (columns - 1) * 12) / columns;
            return Wrap(
              spacing: 12,
              runSpacing: 12,
              children: [
                for (var i = 0; i < cards.length; i++)
                  SizedBox(
                    width: width,
                    child:                       _InsightCard(
                      key: cardKeys[cards[i].group],
                      card: cards[i],
                      index: i,
                      count: _count(cards[i].group),
                      total: _count('visitors'),
                      selected: focus == cards[i].group,
                      pulse: pulses[cards[i].group] ?? 0,
                      onTap: () => _select(cards[i], fromCard: true),
                    ),
                  ),
              ],
            );
          },
        ),
        const SizedBox(height: 16),
        DeskFadeUp(
          key: tableKey,
          delay: const Duration(milliseconds: 60),
          child: _VisitTable(
          search: visitSearch,
          cards: cards,
          visits: visits,
          countOf: _count,
          focus: focus,
          onSelect: _select,
          onSearch: () => setState(() {}),
        ),
        ),
      ],
      ),
    );
  }
}

enum _FxKind { stack, clock, burst, leave }

class _Insight {
  const _Insight(this.group, this.label, this.hint, this.kind, this.c1, this.c2, this.soft, this.icon, this.live);
  final String group;
  final String label;
  final String hint;
  final _FxKind kind;
  final Color c1;
  final Color c2;
  final Color soft;
  final IconData icon;
  final bool live;
}

class _InsightCard extends StatefulWidget {
  const _InsightCard({super.key, required this.card, required this.index, required this.count, required this.total, required this.selected, required this.pulse, required this.onTap});
  final _Insight card;
  final int index;
  final int count;
  final int total;
  final bool selected;
  final int pulse;
  final VoidCallback onTap;

  @override
  State<_InsightCard> createState() => _InsightCardState();
}

class _InsightCardState extends State<_InsightCard> with TickerProviderStateMixin {
  var hover = false;
  late final AnimationController enter;
  late final AnimationController shine;
  late final AnimationController press;

  @override
  void initState() {
    super.initState();
    enter = AnimationController(vsync: this, duration: const Duration(milliseconds: 220));
    Future.delayed(Duration(milliseconds: widget.index * 30), () {
      if (mounted) enter.forward();
    });
    shine = AnimationController(vsync: this, duration: const Duration(milliseconds: 380));
    press = AnimationController(vsync: this, duration: const Duration(milliseconds: 280));
  }

  @override
  void didUpdateWidget(covariant _InsightCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.pulse != oldWidget.pulse) press.forward(from: 0);
  }

  @override
  void dispose() {
    enter.dispose();
    shine.dispose();
    press.dispose();
    super.dispose();
  }

  String get _share {
    if (widget.total <= 0) return '0%';
    return '${((widget.count / widget.total) * 100).round()}%';
  }

  double get _scale {
    final t = press.value;
    if (t == 0 || t == 1) return 1;
    if (t < 0.35) return 1 - 0.06 * (t / 0.35);
    if (t < 0.7) return 0.94 + 0.10 * ((t - 0.35) / 0.35);
    return 1.04 - 0.04 * ((t - 0.7) / 0.3);
  }

  @override
  Widget build(BuildContext context) {
    final card = widget.card;
    final hot = hover || widget.selected;
    const bars = [0.22, 0.34, 0.28, 0.46, 0.40, 0.62, 0.88];
    return Tooltip(
      message: 'View ${card.label} in table',
      waitDuration: const Duration(milliseconds: 280),
      preferBelow: false,
      verticalOffset: 8,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: const Color(0xFFD0D7DE)),
        boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 8, offset: Offset(0, 2))],
      ),
      textStyle: const TextStyle(color: Color(0xFF0F172A), fontSize: 12.5),
      child: MouseRegion(
      onEnter: (_) {
        setState(() => hover = true);
        shine.forward(from: 0);
      },
      onExit: (_) => setState(() => hover = false),
      child: AnimatedSlide(
        duration: const Duration(milliseconds: 140),
        curve: Curves.easeOut,
        offset: Offset(0, hover ? -0.035 : 0),
        child: AnimatedBuilder(
          animation: Listenable.merge([enter, shine, press]),
          builder: (context, _) {
            return Opacity(
              opacity: enter.value,
              child: Transform.translate(
                offset: Offset(0, 18 * (1 - enter.value)),
                child: Transform.scale(
                  scale: _scale,
                  child: Material(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(18),
                    child: InkWell(
                      onTap: widget.onTap,
                      borderRadius: BorderRadius.circular(18),
                      splashColor: const Color(0x140F172A),
                      child: Ink(
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: hot ? card.c1 : const Color(0xFFE3EAEF), width: hot ? 1.6 : 1),
                          boxShadow: [
                            if (hot) BoxShadow(color: card.soft, spreadRadius: 3),
                            BoxShadow(color: card.c2.withValues(alpha: hover ? 0.22 : 0.05), blurRadius: hover ? 22 : 10, offset: const Offset(0, 8)),
                          ],
                        ),
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(18),
                          child: Stack(
                            children: [
                              if (hover)
                                Positioned.fill(
                                  child: IgnorePointer(
                                    child: FractionalTranslation(
                                      translation: Offset(-0.7 + shine.value * 2.1, 0),
                                      child: const FractionallySizedBox(
                                        widthFactor: 0.4,
                                        alignment: Alignment.centerLeft,
                                        child: DecoratedBox(
                                          decoration: BoxDecoration(
                                            gradient: LinearGradient(colors: [Color(0x00FFFFFF), Color(0xA6FFFFFF), Color(0x00FFFFFF)]),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              Padding(
                                padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        AnimatedRotation(
                                          turns: hover ? -0.02 : 0,
                                          duration: const Duration(milliseconds: 450),
                                          child: AnimatedScale(
                                            scale: hover ? 1.08 : 1,
                                            duration: const Duration(milliseconds: 450),
                                            child: Container(
                                              width: 52,
                                              height: 52,
                                              decoration: BoxDecoration(
                                                borderRadius: BorderRadius.circular(15),
                                                gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [card.c1, card.c2]),
                                                boxShadow: [BoxShadow(color: card.c2.withValues(alpha: 0.35), blurRadius: 14, offset: const Offset(0, 8))],
                                              ),
                                              child: Icon(card.icon, color: Colors.white, size: 26),
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text(card.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: Color(0xFF111A28))),
                                              const SizedBox(height: 3),
                                              Row(
                                                children: [
                                                  if (card.live) ...[_LiveDot(color: card.c2), const SizedBox(width: 6)],
                                                  Expanded(child: Text(card.hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5, color: Color(0xFF3A4656)))),
                                                ],
                                              ),
                                            ],
                                          ),
                                        ),
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20), border: Border.all(color: const Color(0xFFE3EAEF))),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              const Icon(Icons.arrow_forward, size: 13, color: ink),
                                              Text(' $_share', style: TextStyle(color: card.c2, fontWeight: FontWeight.w600, fontSize: 12)),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 14),
                                    Row(
                                      crossAxisAlignment: CrossAxisAlignment.end,
                                      children: [
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text('${widget.count}', style: const TextStyle(fontSize: 40, fontWeight: FontWeight.w800, letterSpacing: -1, height: 1, color: Color(0xFF0E1726))),
                                              const SizedBox(height: 6),
                                              Text.rich(TextSpan(children: [
                                                TextSpan(text: _share, style: TextStyle(color: card.c2, fontWeight: FontWeight.w600, fontSize: 13)),
                                                TextSpan(text: ' of ${widget.total} total', style: const TextStyle(color: Color(0xFF3A4656), fontSize: 13)),
                                              ])),
                                            ],
                                          ),
                                        ),
                                        SizedBox(
                                          height: 58,
                                          child: Row(
                                            crossAxisAlignment: CrossAxisAlignment.end,
                                            children: [
                                              for (final height in bars)
                                                Padding(
                                                  padding: const EdgeInsets.symmetric(horizontal: 2),
                                                  child: Container(
                                                    width: 7,
                                                    height: 58 * height * enter.value,
                                                    decoration: BoxDecoration(
                                                      borderRadius: const BorderRadius.vertical(top: Radius.circular(4)),
                                                      gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [card.c1, card.c2]),
                                                    ),
                                                  ),
                                                ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 14),
                                    Row(
                                      children: [
                                        Expanded(
                                          child: SizedBox(
                                            height: 6,
                                            child: Stack(
                                              children: [
                                                Container(decoration: BoxDecoration(color: const Color(0xFFF3F4F6), borderRadius: BorderRadius.circular(6))),
                                                Align(
                                                  alignment: Alignment.centerLeft,
                                                  child: FractionallySizedBox(
                                                    widthFactor: widget.total <= 0 ? 0.04 : (widget.count / widget.total).clamp(0.04, 1),
                                                    child: Container(
                                                      height: 6,
                                                      decoration: BoxDecoration(borderRadius: BorderRadius.circular(6), gradient: LinearGradient(colors: [card.c1, card.c2])),
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 10),
                                        Text(_share, style: const TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF3A4656), fontSize: 11.5)),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                              Positioned(
                                left: 0,
                                right: 0,
                                bottom: 0,
                                height: 3,
                                child: TweenAnimationBuilder<double>(
                                  tween: Tween(begin: 0, end: hot ? 1 : 0),
                                  duration: const Duration(milliseconds: 500),
                                  curve: Curves.easeOutCubic,
                                  builder: (_, value, child) => Align(
                                    alignment: Alignment.centerLeft,
                                    child: FractionallySizedBox(widthFactor: value <= 0 ? 0.001 : value, heightFactor: 1, child: child),
                                  ),
                                  child: DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(colors: [card.c1, card.c2]))),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            );
          },
        ),
      ),
      ),
    );
  }
}

class _LiveDot extends StatefulWidget {
  const _LiveDot({required this.color});
  final Color color;
  @override
  State<_LiveDot> createState() => _LiveDotState();
}

class _LiveDotState extends State<_LiveDot> with SingleTickerProviderStateMixin {
  late final AnimationController ctrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 1800))..repeat();

  @override
  void dispose() {
    ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 10,
      height: 10,
      child: AnimatedBuilder(
        animation: ctrl,
        builder: (context, _) => Stack(
          alignment: Alignment.center,
          children: [
            Opacity(
              opacity: (1 - ctrl.value) * 0.7,
              child: Transform.scale(scale: 1 + ctrl.value * 1.8, child: Container(width: 7, height: 7, decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle))),
            ),
            Container(width: 7, height: 7, decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle)),
          ],
        ),
      ),
    );
  }
}

class _VisitTable extends StatelessWidget {
  const _VisitTable({required this.search, required this.cards, required this.visits, required this.countOf, required this.focus, required this.onSelect, required this.onSearch});
  final TextEditingController search;
  final List<_Insight> cards;
  final List<Map<String, dynamic>> visits;
  final int Function(String group) countOf;
  final String focus;
  final ValueChanged<_Insight> onSelect;
  final VoidCallback onSearch;

  List<Map<String, dynamic>> get _shown {
    final q = search.text.trim().toLowerCase();
    return visits.where((row) {
      final groups = row['groups'];
      final inGroup = groups is List && groups.map((item) => '$item').contains(focus);
      if (!inGroup) return false;
      if (q.isEmpty) return true;
      final blob = '${row['visitor']} ${row['host']} ${row['company']}'.toLowerCase();
      return blob.contains(q);
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    const headers = ['Visitor', 'Host', 'Purpose', 'Location', 'Date', 'Status'];
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        boxShadow: const [BoxShadow(color: Color(0x40145F6E), blurRadius: 28, offset: Offset(0, 14))],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: 3,
              child: const DecoratedBox(decoration: BoxDecoration(color: Color(0xFFE5E7EB))),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 48,
                        height: 48,
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(12),
                          gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF17A2B4), Color(0xFF0B5361)]),
                          boxShadow: const [BoxShadow(color: Color(0x990D5F6E), blurRadius: 16, offset: Offset(0, 8))],
                        ),
                        child: const Icon(Icons.list_alt, color: Colors.white),
                      ),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Recent visits', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: Color(0xFF0F172A))),
                            SizedBox(height: 4),
                            Text('Click a card to filter this list', style: TextStyle(fontSize: 13, color: Color(0xFF64748B))),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: search,
                    onChanged: (_) => onSearch(),
                    decoration: InputDecoration(
                      hintText: 'Visitor, host, or company',
                      prefixIcon: const Icon(Icons.search, color: Color(0xFF94A3B8)),
                      filled: true,
                      fillColor: Colors.white,
                      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE3EAEF))),
                      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF5CC3CF), width: 1.4)),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final card in cards)
                        _FilterTab(label: card.label, count: countOf(card.group), active: focus == card.group, onTap: () => onSelect(card)),
                    ],
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: SizedBox(
                height: 44,
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    decoration: BoxDecoration(color: const Color(0xFFF7F7F7), borderRadius: BorderRadius.circular(12)),
                    child: Row(
                      children: [
                        for (final label in headers)
                          SizedBox(
                            width: label == 'Visitor' || label == 'Purpose' ? 160 : 130,
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 8),
                              child: Text(label.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: 0.8, color: Color(0xFF64748B))),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            if (_shown.isEmpty)
              const Padding(
                padding: EdgeInsets.fromLTRB(16, 18, 16, 36),
                child: Column(
                  children: [
                    Icon(Icons.list_alt, size: 48, color: Color(0xFFE2E8F0)),
                    SizedBox(height: 10),
                    Text('No visits in this view.', style: TextStyle(color: Color(0xFF94A3B8), fontSize: 14)),
                  ],
                ),
              )
            else
              for (final row in _shown)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        for (final cell in [
                          '${row['visitor'] ?? ''}',
                          '${row['host'] ?? ''}',
                          '${row['purposeName'] ?? ''}',
                          '${row['locationName'] ?? ''}',
                          '${row['visitDate'] ?? ''}',
                          _visitLabel('${row['status']}'),
                        ])
                          SizedBox(
                            width: cell == '${row['visitor'] ?? ''}' || cell == '${row['purposeName'] ?? ''}' ? 160 : 130,
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
                              child: Text(cell, style: const TextStyle(color: Color(0xFF0F172A))),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
          ],
        ),
      ),
    );
  }
}

String _visitLabel(String status) {
  switch (status) {
    case 'OPEN':
      return 'Scheduled';
    case 'CHECKED_IN':
      return 'On site';
    case 'CHECKED_OUT':
      return 'Checked out';
    default:
      return status;
  }
}

class _FilterTab extends StatelessWidget {
  const _FilterTab({required this.label, required this.count, required this.active, required this.onTap});
  final String label;
  final int count;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      key: ValueKey(active),
      tween: Tween(begin: active ? 0.92 : 1, end: 1),
      duration: const Duration(milliseconds: 350),
      curve: Curves.easeOutBack,
      builder: (_, scale, child) => Transform.scale(scale: scale, child: child),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(12),
          child: Ink(
            height: 40,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(12),
              color: Colors.white,
              border: Border.all(color: active ? ink : const Color(0xFFE3EAEF)),
              boxShadow: const [BoxShadow(color: Color(0x0A000000), blurRadius: 8, offset: Offset(0, 2))],
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF334155))),
                  const SizedBox(width: 8),
                  Container(
                    height: 20,
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: const Color(0xFFF3F4F6), borderRadius: BorderRadius.circular(10)),
                    child: Text('$count', style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Color(0xFF4A5564))),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _DeskFx {
  static OverlayEntry? _toast;

  static void play(BuildContext context, RenderBox box, _FxKind kind, String message, {VoidCallback? onDone}) {
    final overlay = Overlay.of(context);
    final rect = box.localToGlobal(Offset.zero) & box.size;
    var gone = false;
    late OverlayEntry burst;
    burst = OverlayEntry(
      builder: (_) => _Burst(
        rect: rect,
        kind: kind,
        onDone: () {
          if (gone) return;
          gone = true;
          burst.remove();
          onDone?.call();
        },
      ),
    );
    overlay.insert(burst);
    _toast?.remove();
    late OverlayEntry toast;
    toast = OverlayEntry(builder: (_) => _FxToast(message: message));
    _toast = toast;
    overlay.insert(toast);
    Future.delayed(const Duration(milliseconds: 3200), () {
      if (_toast == toast) {
        toast.remove();
        _toast = null;
      }
    });
  }
}

class _Bit {
  const _Bit({required this.angle, required this.speed, required this.spin, required this.color, required this.round, required this.size, required this.delay});
  final double angle;
  final double speed;
  final double spin;
  final Color color;
  final bool round;
  final double size;
  final double delay;
}

class _Burst extends StatefulWidget {
  const _Burst({required this.rect, required this.kind, required this.onDone});
  final Rect rect;
  final _FxKind kind;
  final VoidCallback onDone;

  @override
  State<_Burst> createState() => _BurstState();
}

class _BurstState extends State<_Burst> with SingleTickerProviderStateMixin {
  late final AnimationController ctrl;
  late final List<_Bit> bits;

  @override
  void initState() {
    super.initState();
    final rand = math.Random();
    const palette = [Color(0xFF17A2B4), Color(0xFF34D9A0), Color(0xFFF39A1F), Color(0xFF5B8CFF), Color(0xFFFF7B8A), Color(0xFF5FE0E6), Color(0xFFFFD34D)];
    final count = widget.kind == _FxKind.burst ? 36 : 0;
    bits = [
      for (var i = 0; i < count; i++)
        _Bit(
          angle: rand.nextDouble() * math.pi * 2,
          speed: 90 + rand.nextDouble() * 160,
          spin: rand.nextDouble() * 6,
          color: palette[i % palette.length],
          round: i % 3 == 0,
          size: 6 + rand.nextDouble() * 6,
          delay: rand.nextDouble() * 0.08,
        ),
    ];
    ctrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 700))..forward().whenComplete(widget.onDone);
  }

  @override
  void dispose() {
    ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: AnimatedBuilder(
        animation: ctrl,
        builder: (context, _) {
          final t = ctrl.value;
          final center = widget.rect.center;
          return Stack(
            children: [
              if (widget.kind == _FxKind.burst)
                for (final bit in bits) _piece(bit, t, center),
              if (widget.kind == _FxKind.stack) ..._docs(t, center),
              if (widget.kind == _FxKind.clock) ..._clock(t, center),
              if (widget.kind == _FxKind.leave) ..._leave(t, center),
            ],
          );
        },
      ),
    );
  }

  Widget _piece(_Bit bit, double t, Offset center) {
    final span = (1 - bit.delay).clamp(0.01, 1);
    final p = ((t - bit.delay) / span).clamp(0.0, 1.0);
    final dx = math.cos(bit.angle) * bit.speed * (0.35 + p);
    final dy = math.sin(bit.angle) * bit.speed * p - 90 * (1 - p) + 220 * p * p;
    final fade = (p < 0.15 ? p / 0.15 : 1 - p).clamp(0.0, 1.0);
    return Positioned(
      left: center.dx + dx,
      top: center.dy + dy,
      child: Opacity(
        opacity: fade,
        child: Transform.rotate(
          angle: bit.spin * p,
          child: Container(
            width: bit.round ? bit.size : bit.size * 0.7,
            height: bit.size * 1.3,
            decoration: BoxDecoration(color: bit.color, borderRadius: BorderRadius.circular(bit.round ? 20 : 2)),
          ),
        ),
      ),
    );
  }

  List<Widget> _docs(double t, Offset center) {
    const count = 7;
    final out = t < 0.45 ? t / 0.45 : t < 0.7 ? 1.0 : (1 - (t - 0.7) / 0.3).clamp(0.0, 1.0);
    final fade = (t < 0.12 ? t / 0.12 : t > 0.82 ? (1 - t) / 0.18 : 1.0).clamp(0.0, 1.0);
    return [
      for (var i = 0; i < count; i++)
        Positioned(
          left: center.dx + math.cos((-150 + (120 / (count - 1)) * i) * math.pi / 180) * (78 + (i % 2) * 26) * out - 16,
          top: center.dy + math.sin((-150 + (120 / (count - 1)) * i) * math.pi / 180) * (78 + (i % 2) * 26) * out - 16,
          child: Opacity(
            opacity: fade,
            child: Transform.rotate(
              angle: (i - 3) * 0.18 * out,
              child: Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(8),
                  boxShadow: const [BoxShadow(color: Color(0x400F6B7A), blurRadius: 8, offset: Offset(0, 4))],
                ),
                child: const Icon(Icons.description_outlined, size: 18, color: Color(0xFF0F6B7A)),
              ),
            ),
          ),
        ),
    ];
  }

  List<Widget> _clock(double t, Offset center) {
    final fade = (t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1.0).clamp(0.0, 1.0);
    return [
      for (var i = 0; i < 3; i++) _ring(center, ((t - i * 0.12) / 0.7).clamp(0.0, 1.0)),
      Positioned(
        left: center.dx - 28,
        top: center.dy - 28,
        child: Opacity(
          opacity: fade,
          child: Container(
            width: 56,
            height: 56,
            decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle, boxShadow: [BoxShadow(color: Color(0x402F5BEA), blurRadius: 16)]),
            child: const Icon(Icons.schedule, color: Color(0xFF2F5BEA), size: 30),
          ),
        ),
      ),
    ];
  }

  Widget _ring(Offset center, double p) {
    final size = 40 + 130 * p;
    return Positioned(
      left: center.dx - size / 2,
      top: center.dy - size / 2,
      child: Opacity(
        opacity: (1 - p).clamp(0.0, 1.0),
        child: Container(
          width: size,
          height: size,
          decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: const Color(0xB32F5BEA), width: 2)),
        ),
      ),
    );
  }

  List<Widget> _leave(double t, Offset center) {
    final fade = (1 - t).clamp(0.0, 1.0);
    return [
      for (var i = 0; i < 6; i++)
        Positioned(
          left: center.dx - 10 + (36 + i * 16) * t,
          top: center.dy - 16 + (i - 2.5) * 12,
          child: Opacity(opacity: fade, child: Icon(Icons.arrow_forward, color: const Color(0xFFE5304A), size: 16 + (i % 3) * 4.0)),
        ),
    ];
  }
}

class _FxToast extends StatelessWidget {
  const _FxToast({required this.message});
  final String message;

  @override
  Widget build(BuildContext context) {
    return Positioned(
      right: 20,
      bottom: 20,
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: 1),
        duration: const Duration(milliseconds: 450),
        curve: Curves.easeOutBack,
        builder: (_, value, child) => Opacity(
          opacity: value.clamp(0, 1),
          child: Transform.translate(offset: Offset(40 * (1 - value), 0), child: child),
        ),
        child: Container(
          constraints: const BoxConstraints(minWidth: 220, maxWidth: 320),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(color: const Color(0xFF0E2A33), borderRadius: BorderRadius.circular(14), boxShadow: const [BoxShadow(color: Color(0x73000000), blurRadius: 24, offset: Offset(0, 12))]),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 30,
                height: 30,
                decoration: BoxDecoration(borderRadius: BorderRadius.circular(9), gradient: const LinearGradient(colors: [Color(0xFF5FE0E6), Color(0xFF17A2B4)])),
                child: const Icon(Icons.info_outline, color: Colors.white, size: 16),
              ),
              const SizedBox(width: 12),
              Flexible(child: Text(message, style: const TextStyle(color: Colors.white, fontSize: 14))),
            ],
          ),
        ),
      ),
    );
  }
}

class VisitorsPage extends StatefulWidget {
  const VisitorsPage({super.key, required this.api, required this.site, this.showRegister = true});
  final VimanApi api;
  final Map<String, dynamic>? site;
  final bool showRegister;
  @override
  State<VisitorsPage> createState() => _VisitorsPageState();
}

class _VisitorsPageState extends State<VisitorsPage> {
  List<Map<String, dynamic>> rows = [];
  final selected = <String>{};
  var error = '';
  var printing = false;

  @override
  void initState() {
    super.initState();
    deskArrivals.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    deskArrivals.removeListener(_load);
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final data = await widget.api.send('/visitor-registrations', query: {
        'board': '1',
        if (locationIdOf(widget.site) != null) 'locationId': locationIdOf(widget.site)!,
      });
      final list = data is Map && data['registrations'] is List ? data['registrations'] as List : const [];
      setState(() => rows = list.whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList());
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  Future<void> printPass(Map<String, dynamic> row) async {
    await printRows([row]);
  }

  Future<void> printRows(List<Map<String, dynamic>> chosen) async {
    final open = chosen.where((row) => _visitStatus(row) == 'OPEN').toList();
    if (open.isEmpty || printing) return;
    setState(() => printing = true);
    try {
      final passes = <Map<String, dynamic>>[];
      for (final row in open) {
        final data = await widget.api.send('/visitor-registrations/${row['id']}/pass', method: 'POST');
        if (data is Map) passes.add(await passWithPhoto(widget.api, data, '${row['id']}'));
        await widget.api.send('/visitor-registrations/check-in', method: 'POST', body: {'registrationId': '${row['id']}'});
      }
      if (passes.isNotEmpty) await printVisitorPasses(passes);
      setState(() {
        error = '';
        selected.removeAll(open.map((row) => '${row['id']}'));
      });
      await _load();
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => printing = false);
    }
  }

  Future<void> moveVisit(String action, Map<String, dynamic> row) async {
    if (printing) return;
    setState(() => printing = true);
    try {
      await widget.api.send('/visitor-registrations/$action', method: 'POST', body: {'registrationId': '${row['id']}'});
      setState(() => error = '');
      await _load();
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => printing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: widget.showRegister
          ? FloatingActionButton.extended(
        backgroundColor: teal,
        foregroundColor: Colors.white,
        onPressed: () async {
          await Navigator.of(context).push(MaterialPageRoute(builder: (_) => VisitorApp(api: widget.api, staff: true, initialLocation: widget.site)));
          _load();
        },
        label: const Text('Register'),
      )
          : null,
      body: RefexWash(
        child: LayoutBuilder(
        builder: (context, constraints) {
          final wide = constraints.maxWidth >= 980;
          final waiting = rows.where((row) => _visitStatus(row) == 'OPEN').toList();
          final onSite = rows.where((row) => _visitStatus(row) == 'CHECKED_IN').toList();
          final left = rows.where((row) => _visitStatus(row) == 'CHECKED_OUT').toList();
          final lanes = [
            _visitLane(
              title: 'To print',
              hint: 'Print the card to move them on site',
              icon: Icons.print_outlined,
              c1: const Color(0xFF7EB0FF),
              c2: const Color(0xFF2F6FE4),
              soft: const Color(0xFFEAF2FF),
              wash: const Color(0xFFF4F8FF),
              bar: const Color(0xFF3B82F6),
              rows: waiting,
            ),
            _visitLane(
              title: 'On site',
              hint: 'Card printed, still inside',
              icon: Icons.how_to_reg_outlined,
              c1: const Color(0xFF5DDEAA),
              c2: const Color(0xFF0C9F68),
              soft: const Color(0xFFE7F9F1),
              wash: const Color(0xFFF2FCF7),
              bar: const Color(0xFF12B981),
              rows: onSite,
            ),
            _visitLane(
              title: 'Checked out',
              hint: 'Left the site',
              icon: Icons.logout,
              c1: const Color(0xFFFF9AA6),
              c2: const Color(0xFFE11D48),
              soft: const Color(0xFFFFF0F2),
              wash: const Color(0xFFFFF6F7),
              bar: const Color(0xFFEF4444),
              rows: left,
            ),
          ];
          final allWaitingSelected = waiting.isNotEmpty && waiting.every((row) => selected.contains('${row['id']}'));
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Wrap(
                spacing: 12,
                runSpacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  OutlinedButton(
                    onPressed: waiting.isEmpty || printing
                        ? null
                        : () => setState(() {
                            final ids = waiting.map((row) => '${row['id']}').toSet();
                            if (ids.every(selected.contains)) {
                              selected.removeAll(ids);
                            } else {
                              selected.addAll(ids);
                            }
                          }),
                    child: Text(allWaitingSelected ? 'Clear selection' : 'Select all'),
                  ),
                  FilledButton(
                    onPressed: selected.isEmpty || printing ? null : () => printRows(rows.where((row) => selected.contains('${row['id']}')).toList()),
                    child: Text(printing ? 'Printing…' : 'Print selected (${selected.length})'),
                  ),
                ],
              ),
              if (error.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(error, style: const TextStyle(color: Color(0xFFE5304A))),
              ],
              const SizedBox(height: 16),
              if (!wide)
                for (var i = 0; i < lanes.length; i++) ...[
                  if (i > 0) const SizedBox(height: 18),
                  lanes[i],
                ],
              if (wide)
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (var i = 0; i < lanes.length; i++) ...[
                      if (i > 0) const SizedBox(width: 16),
                      Expanded(child: lanes[i]),
                    ],
                  ],
                ),
            ],
          );
        },
        ),
      ),
    );
  }

  String _visitStatus(Map<String, dynamic> row) => '${row['status'] ?? ''}'.toUpperCase();

  bool _printed(Map<String, dynamic> row) => row['printed'] == true;

  Widget _visitLane({
    required String title,
    required String hint,
    required IconData icon,
    required Color c1,
    required Color c2,
    required Color soft,
    required Color wash,
    required Color bar,
    required List<Map<String, dynamic>> rows,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: wash,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: c1.withValues(alpha: 0.85)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
            child: Row(
              children: [
                _toneIcon(icon, c1, c2),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: c2)),
                      const SizedBox(height: 2),
                      Text(hint, style: const TextStyle(fontSize: 12.5, color: Color(0xFF3A4656))),
                    ],
                  ),
                ),
                Text('${rows.length}', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800, color: c2, height: 1)),
              ],
            ),
          ),
          if (rows.isEmpty)
            const Padding(
              padding: EdgeInsets.fromLTRB(16, 0, 16, 16),
              child: Text('None', style: TextStyle(color: muted)),
            ),
          for (final row in rows) _visitCard(row, c1, c2, soft, bar),
          Container(height: 5, color: bar),
        ],
      ),
    );
  }

  String _tagFor(Map<String, dynamic> row) {
    final status = _visitStatus(row);
    final printed = _printed(row);
    if (status == 'CHECKED_OUT') return 'Checked out';
    if (status == 'CHECKED_IN') return printed ? 'On site' : 'Print card';
    return printed ? 'Check in' : 'To print';
  }

  Widget _visitCard(Map<String, dynamic> row, Color c1, Color c2, Color soft, Color bar) {
    final status = _visitStatus(row);
    final printed = _printed(row);
    final id = '${row['id']}';
    final detail = [
      '${row['purposeName'] ?? ''}',
      '${row['hostName'] ?? ''}',
      '${row['visitDate'] ?? ''}',
      '${row['locationName'] ?? ''}',
    ].where((part) => part.trim().isNotEmpty && part != 'null').join(' · ');
    return Padding(
      padding: const EdgeInsets.fromLTRB(10, 0, 10, 10),
      child: _toneCard(
        c1: c1,
        c2: c2,
        soft: soft,
        bar: bar,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                if (status == 'OPEN')
                  Checkbox(
                    value: selected.contains(id),
                    activeColor: c2,
                    onChanged: printing
                        ? null
                        : (value) => setState(() {
                            if (value == true) {
                              selected.add(id);
                            } else {
                              selected.remove(id);
                            }
                          }),
                  ),
                _toneIcon(Icons.person_outline, c1, c2, size: 40),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${row['name']}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFF111A28))),
                      Text('${row['registrationNo']}', style: const TextStyle(color: muted, fontSize: 12)),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(color: soft, borderRadius: BorderRadius.circular(20), border: Border.all(color: c1.withValues(alpha: 0.7))),
                  child: Text(_tagFor(row), style: TextStyle(color: c2, fontSize: 11, fontWeight: FontWeight.w800)),
                ),
              ],
            ),
            if (detail.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(detail, style: const TextStyle(color: Color(0xFF3A4656), height: 1.3)),
            ],
            if (status == 'OPEN' || status == 'CHECKED_IN')
              Align(
                alignment: Alignment.centerRight,
                child: Wrap(
                  spacing: 4,
                  children: [
                    if (status == 'OPEN')
                      TextButton(
                        onPressed: printing ? null : () => printPass(row),
                        style: TextButton.styleFrom(foregroundColor: c2),
                        child: const Text('Print'),
                      ),
                    if (status == 'OPEN' && printed)
                      TextButton(
                        onPressed: printing ? null : () => moveVisit('check-in', row),
                        style: TextButton.styleFrom(foregroundColor: c2),
                        child: const Text('Check in'),
                      ),
                    if (status == 'CHECKED_IN')
                      TextButton(
                        onPressed: printing ? null : () => moveVisit('check-out', row),
                        style: TextButton.styleFrom(foregroundColor: c2),
                        child: const Text('Check out'),
                      ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _toneIcon(IconData icon, Color c1, Color c2, {double size = 48}) {
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(14),
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [c1, c2]),
        boxShadow: [BoxShadow(color: c2.withValues(alpha: 0.35), blurRadius: 12, offset: const Offset(0, 6))],
      ),
      child: Icon(icon, color: Colors.white, size: size * 0.5),
    );
  }

  Widget _toneCard({required Color c1, required Color c2, required Color soft, required Color bar, required Widget child}) {
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: c1.withValues(alpha: 0.7)),
        boxShadow: [
          BoxShadow(color: soft, spreadRadius: 1),
          BoxShadow(color: c2.withValues(alpha: 0.1), blurRadius: 16, offset: const Offset(0, 8)),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(padding: const EdgeInsets.fromLTRB(14, 14, 14, 12), child: child),
          Container(height: 4, color: bar),
        ],
      ),
    );
  }
}

class OnSitePage extends StatefulWidget {
  const OnSitePage({super.key, required this.api, required this.site});
  final VimanApi api;
  final Map<String, dynamic>? site;
  @override
  State<OnSitePage> createState() => _OnSitePageState();
}

class _OnSitePageState extends State<OnSitePage> {
  final token = TextEditingController();
  final query = TextEditingController();
  List<Map<String, dynamic>> rows = [];
  var error = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    token.dispose();
    query.dispose();
    super.dispose();
  }

  Future<void> search() async {
    try {
      final data = await widget.api.send('/visitor-registrations/search', query: {
        'q': query.text.trim(),
        if (locationIdOf(widget.site) != null) 'locationId': locationIdOf(widget.site)!,
      });
      final list = data is Map && data['visits'] is List ? data['visits'] as List : const [];
      setState(() {
        error = '';
        rows = list.whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList();
      });
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  Future<void> _load() async {
    try {
      final data = await widget.api.send('/visitor-registrations/on-site', query: {
        if (locationIdOf(widget.site) != null) 'locationId': locationIdOf(widget.site)!,
      });
      final list = data is Map && data['visits'] is List ? data['visits'] as List : const [];
      setState(() => rows = list.whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList());
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  Future<void> act(String action) async {
    try {
      await widget.api.send('/visitor-registrations/$action', method: 'POST', body: {'token': token.text.trim()});
      token.clear();
      await _load();
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        TextField(controller: token, decoration: labeledField('PASS CODE', Icons.qr_code_2)),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: TextField(controller: query, decoration: labeledField('SEARCH', Icons.search), onSubmitted: (_) => search())),
          const SizedBox(width: 8),
          FilledButton(onPressed: search, child: iconText(Icons.search, 'Search')),
          const SizedBox(width: 8),
          OutlinedButton(onPressed: _load, child: const Text('On site')),
        ]),
        const SizedBox(height: 8),
        Row(children: [
          FilledButton(onPressed: () => act('check-in'), child: const Text('Check in')),
          const SizedBox(width: 8),
          OutlinedButton(onPressed: () => act('check-out'), child: const Text('Check out')),
        ]),
        if (error.isNotEmpty) Text(error, style: const TextStyle(color: Color(0xFFE5304A))),
        const SizedBox(height: 12),
        for (final row in rows) ListTile(title: Text('${row['visitor'] ?? row['name'] ?? ''}'), subtitle: Text('${row['registrationNo'] ?? ''}')),
      ],
    );
  }
}

class EmployeesPage extends StatefulWidget {
  const EmployeesPage({super.key, required this.api, required this.site});
  final VimanApi api;
  final Map<String, dynamic>? site;
  @override
  State<EmployeesPage> createState() => _EmployeesPageState();
}

class _EmployeesPageState extends State<EmployeesPage> {
  final query = TextEditingController();
  List<Map<String, dynamic>> rows = [];
  var error = '';
  var loading = true;
  var page = 1;
  var total = 0;
  var pageSize = 25;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) search();
    });
  }

  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  Future<void> search({int nextPage = 1}) async {
    if (mounted) setState(() => loading = true);
    try {
      final data = await widget.api.send('/employees', query: {
        'q': query.text.trim(),
        'page': '$nextPage',
        if (locationIdOf(widget.site) != null) 'locationId': locationIdOf(widget.site)!,
      });
      final list = data is Map && data['employees'] is List ? data['employees'] as List : const [];
      if (!mounted) return;
      setState(() {
        error = '';
        loading = false;
        page = data is Map ? int.tryParse('${data['page']}') ?? nextPage : nextPage;
        total = data is Map ? int.tryParse('${data['total']}') ?? list.length : list.length;
        pageSize = data is Map ? int.tryParse('${data['pageSize']}') ?? 25 : 25;
        rows = list.whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList();
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        loading = false;
        error = '$err';
      });
    }
  }

  Future<void> sync() async {
    try {
      await widget.api.send('/employees/sync', method: 'POST');
      await search();
    } catch (err) {
      if (!mounted) return;
      setState(() => error = '$err');
    }
  }

  @override
  Widget build(BuildContext context) {
    final pages = pageSize == 0 ? 1 : (total / pageSize).ceil();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        LayoutBuilder(
          builder: (context, constraints) {
            final field = TextField(controller: query, decoration: labeledField('SEARCH', Icons.search), onSubmitted: (_) => search());
            final actions = [
              FilledButton(onPressed: loading ? null : () => search(), child: iconText(Icons.search, 'Search')),
              OutlinedButton(onPressed: sync, child: iconText(Icons.sync, 'Sync')),
            ];
            if (constraints.maxWidth < 560) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  field,
                  const SizedBox(height: 8),
                  Wrap(spacing: 8, runSpacing: 8, children: actions),
                ],
              );
            }
            return Row(
              children: [
                Expanded(child: field),
                const SizedBox(width: 8),
                actions[0],
                const SizedBox(width: 8),
                actions[1],
              ],
            );
          },
        ),
        const SizedBox(height: 16),
        if (error.isNotEmpty) Text(error, style: const TextStyle(color: Color(0xFFE5304A))),
        if (loading)
          const Padding(padding: EdgeInsets.symmetric(vertical: 32), child: Center(child: CircularProgressIndicator()))
        else if (rows.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 32),
            child: Text(
              query.text.trim().isEmpty ? 'No employees are loaded.' : 'No employees match that search.',
              style: const TextStyle(color: muted),
            ),
          )
        else
          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: line),
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: DataTable(
                  headingRowColor: const WidgetStatePropertyAll(Color(0xFFF7F7F7)),
                  columns: const [
                    DataColumn(label: Text('CODE')),
                    DataColumn(label: Text('NAME')),
                    DataColumn(label: Text('DEPARTMENT')),
                    DataColumn(label: Text('DESIGNATION')),
                    DataColumn(label: Text('EMAIL')),
                    DataColumn(label: Text('MOBILE')),
                    DataColumn(label: Text('SITE')),
                    DataColumn(label: Text('HOST')),
                  ],
                  rows: [
                    for (final row in rows)
                      DataRow(cells: [
                        DataCell(Text('${row['employeeCode'] ?? ''}')),
                        DataCell(Text('${row['name'] ?? ''}')),
                        DataCell(Text('${row['departmentName'] ?? ''}')),
                        DataCell(Text('${row['designation'] ?? ''}')),
                        DataCell(Text('${row['email'] ?? ''}')),
                        DataCell(Text('${row['mobile'] ?? ''}')),
                        DataCell(Text('${row['siteName'] ?? row['location'] ?? ''}')),
                        DataCell(Text(row['canHost'] == true ? 'Yes' : 'No')),
                      ]),
                  ],
                ),
              ),
            ),
          ),
        if (!loading && total > pageSize)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Row(
              children: [
                OutlinedButton(onPressed: page <= 1 ? null : () => search(nextPage: page - 1), child: const Text('Previous')),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Text('Page $page of $pages', style: const TextStyle(color: muted)),
                ),
                OutlinedButton(onPressed: page >= pages ? null : () => search(nextPage: page + 1), child: const Text('Next')),
              ],
            ),
          ),
      ],
    );
  }
}

