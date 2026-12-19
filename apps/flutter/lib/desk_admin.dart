import 'package:flutter/material.dart';

import 'api.dart';
import 'csv_save.dart' if (dart.library.html) 'csv_save_web.dart';
import 'theme.dart';

List<Map<String, dynamic>> mapList(dynamic data, String key) {
  if (data is Map && data[key] is List) {
    return (data[key] as List).whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
  }
  return [];
}

Map<String, dynamic> staffUser(Map<String, dynamic> me) {
  final user = me['user'];
  if (user is Map) return Map<String, dynamic>.from(user);
  return me;
}

String? locationIdOf(Map<String, dynamic>? site) {
  final id = '${site?['id'] ?? ''}'.trim();
  return id.isEmpty ? null : id;
}

bool allows(Map<String, dynamic> me, String permission) {
  final list = staffUser(me)['permissions'];
  if (list is! List) return false;
  return list.any((item) => item == permission);
}

bool isSuperAdmin(Map<String, dynamic> me) {
  return '${staffUser(me)['role'] ?? ''}'.split(',').map((part) => part.trim()).contains('Super Administrator');
}

bool isReception(Map<String, dynamic> me) {
  final names = '${staffUser(me)['role'] ?? ''}'.split(',').map((part) => part.trim());
  return names.contains('Reception') && !names.contains('Super Administrator');
}

class PurposesPage extends StatefulWidget {
  const PurposesPage({super.key, required this.api, required this.me});
  final VimanApi api;
  final Map<String, dynamic> me;

  @override
  State<PurposesPage> createState() => _PurposesPageState();
}

class _PurposesPageState extends State<PurposesPage> {
  final name = TextEditingController();
  final editName = TextEditingController();
  List<Map<String, dynamic>> rows = [];
  String? editingId;
  var error = '';
  var busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    name.dispose();
    editName.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final data = await widget.api.send('/purposes');
      setState(() {
        error = '';
        rows = mapList(data, 'purposes');
      });
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  Future<void> create() async {
    if (name.text.trim().length < 2) {
      setState(() => error = 'Enter a purpose.');
      return;
    }
    setState(() => busy = true);
    try {
      await widget.api.send('/purposes', method: 'POST', body: {'name': name.text.trim()});
      name.clear();
      await _load();
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> saveEdit() async {
    if (editingId == null || editName.text.trim().length < 2) {
      setState(() => error = 'Enter a purpose.');
      return;
    }
    setState(() => busy = true);
    try {
      await widget.api.send('/purposes/$editingId', method: 'PATCH', body: {'name': editName.text.trim()});
      editingId = null;
      await _load();
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> toggle(Map<String, dynamic> row) async {
    try {
      await widget.api.send('/purposes/${row['id']}', method: 'PATCH', body: {'active': row['active'] != true});
      await _load();
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  @override
  Widget build(BuildContext context) {
    final canCreate = allows(widget.me, 'purposes.create');
    final canUpdate = allows(widget.me, 'purposes.update');
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text('Purposes', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: ink)),
        const Text('Reasons a visitor can give for coming in.', style: TextStyle(color: muted)),
        if (error.isNotEmpty) Text(error, style: const TextStyle(color: Color(0xFFE5304A))),
        if (canCreate) ...[
          const SizedBox(height: 12),
          TextField(controller: name, decoration: labeledField('NEW PURPOSE', Icons.flag_outlined)),
          const SizedBox(height: 8),
          FilledButton(onPressed: busy ? null : create, child: iconText(Icons.add, busy ? 'Saving…' : 'Add')),
        ],
        if (editingId != null) ...[
          const SizedBox(height: 12),
          TextField(controller: editName, decoration: labeledField('NAME', Icons.edit_outlined)),
          const SizedBox(height: 8),
          Row(children: [
            OutlinedButton(onPressed: () => setState(() => editingId = null), child: const Text('Cancel')),
            const SizedBox(width: 8),
            FilledButton(onPressed: busy ? null : saveEdit, child: const Text('Save')),
          ]),
        ],
        for (final row in rows)
          ListTile(
            title: Text('${row['name']}'),
            subtitle: Text(row['active'] == true ? 'Active' : 'Inactive'),
            trailing: canUpdate
                ? Wrap(
                    spacing: 4,
                    children: [
                      if (row['isOther'] != true)
                        TextButton(
                          onPressed: () => setState(() {
                            editingId = '${row['id']}';
                            editName.text = '${row['name']}';
                          }),
                          child: const Text('Edit'),
                        ),
                      TextButton(onPressed: () => toggle(row), child: Text(row['active'] == true ? 'Deactivate' : 'Activate')),
                    ],
                  )
                : null,
          ),
      ],
    );
  }
}

class UsersPage extends StatefulWidget {
  const UsersPage({super.key, required this.api, required this.me});
  final VimanApi api;
  final Map<String, dynamic> me;

  @override
  State<UsersPage> createState() => _UsersPageState();
}

class _UsersPageState extends State<UsersPage> {
  final name = TextEditingController();
  final email = TextEditingController();
  final password = TextEditingController();
  List<Map<String, dynamic>> users = [];
  List<Map<String, dynamic>> roles = [];
  List<Map<String, dynamic>> sites = [];
  String roleId = '';
  String locationId = '';
  var showForm = false;
  var error = '';
  var busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    name.dispose();
    email.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final data = await widget.api.send('/users');
      setState(() {
        error = '';
        users = mapList(data, 'users');
        roles = mapList(data, 'roles');
        sites = mapList(data, 'locations');
      });
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  bool get roleNeedsLocation => roles.where((role) => role['id'] == roleId).any((role) => role['needsLocation'] == true);

  Future<void> create() async {
    if (name.text.trim().isEmpty || email.text.trim().isEmpty || password.text.length < 8 || roleId.isEmpty) {
      setState(() => error = 'Enter a name, email, a password of at least 8 characters, and a role.');
      return;
    }
    if (roleNeedsLocation && locationId.isEmpty) {
      setState(() => error = 'Choose a location for this role.');
      return;
    }
    setState(() => busy = true);
    try {
      await widget.api.send('/users', method: 'POST', body: {
        'name': name.text.trim(),
        'email': email.text.trim(),
        'password': password.text,
        'roleId': roleId,
        if (locationId.isNotEmpty) 'locationId': locationId,
      });
      name.clear();
      email.clear();
      password.clear();
      roleId = '';
      locationId = '';
      showForm = false;
      await _load();
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> deactivateUser(Map<String, dynamic> user) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Remove user'),
        content: Text('Remove ${user['name']}? They will not be able to sign in.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Remove')),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await widget.api.send('/users/${user['id']}/deactivate', method: 'POST');
      await _load();
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  @override
  Widget build(BuildContext context) {
    final canCreate = allows(widget.me, 'users.create');
    final canDeactivate = allows(widget.me, 'users.deactivate');
    final selfId = '${staffUser(widget.me)['id'] ?? ''}';
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            const Expanded(child: Text('Users', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: ink))),
            if (canCreate) FilledButton(onPressed: () => setState(() => showForm = !showForm), child: iconText(showForm ? Icons.close : Icons.person_add_alt_1_outlined, showForm ? 'Close' : 'Add user')),
          ],
        ),
        const Text('People who can sign in.', style: TextStyle(color: muted)),
        if (error.isNotEmpty) Text(error, style: const TextStyle(color: Color(0xFFE5304A))),
        if (showForm) ...[
          const SizedBox(height: 12),
          TextField(controller: name, decoration: labeledField('NAME', Icons.badge_outlined)),
          const SizedBox(height: 8),
          TextField(controller: email, decoration: labeledField('EMAIL', Icons.mail_outline)),
          const SizedBox(height: 8),
          TextField(controller: password, obscureText: true, decoration: labeledField('PASSWORD', Icons.lock_outline)),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            initialValue: roleId.isEmpty ? null : roleId,
            decoration: const InputDecoration(labelText: 'ROLE'),
            items: [for (final role in roles) DropdownMenuItem(value: '${role['id']}', child: Text('${role['name']}'))],
            onChanged: (value) => setState(() => roleId = value ?? ''),
          ),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            initialValue: locationId.isEmpty ? '' : locationId,
            decoration: InputDecoration(labelText: roleNeedsLocation ? 'LOCATION' : 'LOCATION (OPTIONAL)'),
            items: [
              DropdownMenuItem(value: '', child: Text(roleNeedsLocation ? 'Choose a location' : 'All locations')),
              for (final site in sites) DropdownMenuItem(value: '${site['id']}', child: Text('${site['name']}')),
            ],
            onChanged: (value) => setState(() => locationId = value ?? ''),
          ),
          const SizedBox(height: 8),
          FilledButton(onPressed: busy ? null : create, child: Text(busy ? 'Saving…' : 'Save')),
        ],
        for (final user in users)
          ListTile(
            title: Text('${user['name']}'),
            subtitle: Text('${user['email']} · ${_named(user['role'])} · ${_named(user['location'], empty: 'All locations')} · ${user['status']}'),
            trailing: canDeactivate && user['status'] == 'ACTIVE' && user['id'] != selfId
                ? TextButton(onPressed: () => deactivateUser(user), child: const Text('Remove'))
                : null,
          ),
      ],
    );
  }
}

class RolesPage extends StatefulWidget {
  const RolesPage({super.key, required this.api, required this.me});
  final VimanApi api;
  final Map<String, dynamic> me;

  @override
  State<RolesPage> createState() => _RolesPageState();
}

class _RolesPageState extends State<RolesPage> {
  final roleName = TextEditingController();
  List<Map<String, dynamic>> permissions = [];
  List<Map<String, dynamic>> roles = [];
  String selectedId = '';
  List<String> draft = [];
  var creating = false;
  var error = '';
  var busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    roleName.dispose();
    super.dispose();
  }

  Map<String, dynamic>? get selected {
    for (final role in roles) {
      if (role['id'] == selectedId) return role;
    }
    return null;
  }

  Future<void> _load([String? keep]) async {
    try {
      final data = await widget.api.send('/roles');
      final nextRoles = mapList(data, 'roles');
      final next = nextRoles.where((role) => role['id'] == (keep ?? selectedId)).firstOrNull ?? (nextRoles.isEmpty ? null : nextRoles.first);
      setState(() {
        error = '';
        permissions = mapList(data, 'permissions');
        roles = nextRoles;
        selectedId = next == null ? '' : '${next['id']}';
        draft = _ids(next?['permissionIds']);
      });
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  bool get dirty {
    final saved = _ids(selected?['permissionIds']);
    if (saved.length != draft.length) return true;
    final left = [...saved]..sort();
    final right = [...draft]..sort();
    for (var i = 0; i < left.length; i++) {
      if (left[i] != right[i]) return true;
    }
    return false;
  }

  Future<void> save() async {
    final role = selected;
    if (role == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Save'),
        content: const Text('Save permission changes?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Save')),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => busy = true);
    try {
      await widget.api.send('/roles/${role['id']}/permissions', method: 'PUT', body: {'permissionIds': draft});
      await _load('${role['id']}');
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> createRole() async {
    final name = roleName.text.trim();
    if (name.isEmpty) {
      setState(() => error = 'Enter a role name.');
      return;
    }
    setState(() => busy = true);
    try {
      final data = await widget.api.send('/roles', method: 'POST', body: {'name': name, 'permissionIds': draft});
      roleName.clear();
      creating = false;
      final id = data is Map ? '${data['id'] ?? ''}' : '';
      await _load(id.isEmpty ? null : id);
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> removeRole(Map<String, dynamic> role) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Remove role'),
        content: Text('Remove ${role['name']}? It can no longer be given to anyone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Remove')),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => busy = true);
    try {
      await widget.api.send('/roles/${role['id']}', method: 'DELETE');
      await _load();
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final role = selected;
    final locked = role?['name'] == 'Super Administrator';
    final canUpdate = allows(widget.me, 'roles.update');
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            const Expanded(child: Text('Roles', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: ink))),
            if (canUpdate)
              FilledButton(
                onPressed: busy
                    ? null
                    : () => setState(() {
                        creating = !creating;
                        error = '';
                        if (creating) {
                          roleName.clear();
                          draft = [];
                        } else if (role != null) {
                          draft = _ids(role['permissionIds']);
                        }
                      }),
                child: iconText(creating ? Icons.close : Icons.add, creating ? 'Close' : 'Add role'),
              ),
          ],
        ),
        const Text('What each role is allowed to do.', style: TextStyle(color: muted)),
        if (error.isNotEmpty) Text(error, style: const TextStyle(color: Color(0xFFE5304A))),
        if (creating) ...[
          const SizedBox(height: 12),
          TextField(controller: roleName, decoration: labeledField('ROLE NAME', Icons.badge_outlined)),
          const SizedBox(height: 8),
          for (final permission in permissions)
            CheckboxListTile(
              value: draft.contains('${permission['id']}'),
              onChanged: (value) => setState(() {
                final id = '${permission['id']}';
                if (value == true) {
                  draft = [...draft, id];
                } else {
                  draft = draft.where((item) => item != id).toList();
                }
              }),
              title: Text('${permission['label']}'),
              controlAffinity: ListTileControlAffinity.leading,
            ),
          FilledButton(onPressed: busy ? null : createRole, child: Text(busy ? 'Saving…' : 'Save role')),
        ],
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          children: [
            for (final item in roles)
              ChoiceChip(
                label: Text('${item['name']}'),
                selected: item['id'] == selectedId,
                onSelected: creating
                    ? null
                    : (_) => setState(() {
                        selectedId = '${item['id']}';
                        draft = _ids(item['permissionIds']);
                      }),
              ),
          ],
        ),
        if (!creating && role != null) ...[
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: Text('${role['name']}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700))),
              if (canUpdate && !locked)
                TextButton(onPressed: busy ? null : () => removeRole(role), child: const Text('Remove')),
            ],
          ),
          if (locked) const Text('User and role access stays on for this role.', style: TextStyle(color: muted)),
          for (final permission in permissions)
            CheckboxListTile(
              value: draft.contains('${permission['id']}'),
              onChanged: locked || !canUpdate
                  ? null
                  : (value) => setState(() {
                      final id = '${permission['id']}';
                      if (value == true) {
                        draft = [...draft, id];
                      } else {
                        draft = draft.where((item) => item != id).toList();
                      }
                    }),
              title: Text('${permission['label']}'),
              controlAffinity: ListTileControlAffinity.leading,
            ),
          if (canUpdate)
            Row(children: [
              OutlinedButton(
                onPressed: !dirty || busy ? null : () => setState(() => draft = _ids(role['permissionIds'])),
                child: const Text('Cancel'),
              ),
              const SizedBox(width: 8),
              FilledButton(onPressed: !dirty || busy ? null : save, child: Text(busy ? 'Saving…' : 'Save')),
            ]),
        ],
      ],
    );
  }
}

class ReportsPage extends StatefulWidget {
  const ReportsPage({super.key, required this.api, required this.me, required this.site});
  final VimanApi api;
  final Map<String, dynamic> me;
  final Map<String, dynamic>? site;

  @override
  State<ReportsPage> createState() => _ReportsPageState();
}

class _ReportsPageState extends State<ReportsPage> {
  final hostQuery = TextEditingController();
  DateTime from = DateTime.now();
  DateTime to = DateTime.now();
  String purposeId = '';
  String status = '';
  String hostId = '';
  String hostName = '';
  List<Map<String, dynamic>> purposes = [];
  List<Map<String, dynamic>> hosts = [];
  List<Map<String, dynamic>> visits = [];
  var approvalEnabled = false;
  var error = '';
  var loading = true;
  var downloading = false;

  @override
  void initState() {
    super.initState();
    _load(1);
  }

  @override
  void dispose() {
    hostQuery.dispose();
    super.dispose();
  }

  String _day(DateTime value) => '${value.year.toString().padLeft(4, '0')}-${value.month.toString().padLeft(2, '0')}-${value.day.toString().padLeft(2, '0')}';

  Future<void> _load(int page) async {
    setState(() => loading = true);
    try {
      final data = await widget.api.send('/reports', query: {
        'from': _day(from),
        'to': _day(to),
        'page': '$page',
        if (purposeId.isNotEmpty) 'purposeId': purposeId,
        if (status.isNotEmpty) 'status': status,
        if (hostId.isNotEmpty) 'hostId': hostId,
        if (locationIdOf(widget.site) != null) 'locationId': locationIdOf(widget.site)!,
      });
      setState(() {
        error = '';
        purposes = mapList(data, 'purposes');
        visits = mapList(data, 'visits');
        approvalEnabled = data is Map && data['approvalEnabled'] == true;
      });
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> downloadCsv() async {
    setState(() {
      downloading = true;
      error = '';
    });
    try {
      final bytes = await widget.api.csv('/reports/export', query: {
        'from': _day(from),
        'to': _day(to),
        if (purposeId.isNotEmpty) 'purposeId': purposeId,
        if (status.isNotEmpty) 'status': status,
        if (hostId.isNotEmpty) 'hostId': hostId,
        if (locationIdOf(widget.site) != null) 'locationId': locationIdOf(widget.site)!,
      });
      saveCsv('viman-reports-${_day(from)}-to-${_day(to)}.csv', bytes);
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => downloading = false);
    }
  }

  Future<void> searchHosts() async {
    if (hostQuery.text.trim().length < 2) {
      setState(() => error = 'Type at least 2 characters.');
      return;
    }
    try {
      final data = await widget.api.send('/reports/hosts', query: {
        'q': hostQuery.text.trim(),
        if (locationIdOf(widget.site) != null) 'locationId': locationIdOf(widget.site)!,
      });
      setState(() {
        error = '';
        hosts = mapList(data, 'hosts');
        if (hosts.isEmpty) error = 'No active host matches.';
      });
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  Future<void> decide(Map<String, dynamic> visit, String action) async {
    try {
      await widget.api.send('/reports/${visit['id']}/$action', method: 'POST');
      await _load(1);
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  Future<void> setApproval(bool enabled) async {
    try {
      await widget.api.send('/reports/approval', method: 'PATCH', body: {'enabled': enabled});
      await _load(1);
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text('Reports', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: ink)),
        const Text('Visits for the dates you choose.', style: TextStyle(color: muted)),
        if (allows(widget.me, 'settings.update'))
          SwitchListTile(
            value: approvalEnabled,
            onChanged: setApproval,
            title: const Text('Host must approve a visit'),
            contentPadding: EdgeInsets.zero,
          ),
        Row(children: [
          Expanded(child: OutlinedButton(onPressed: () async {
            final picked = await showDatePicker(context: context, firstDate: DateTime(2020), lastDate: DateTime.now().add(const Duration(days: 365)), initialDate: from);
            if (picked != null) setState(() => from = picked);
          }, child: Text('From ${_day(from)}'))),
          const SizedBox(width: 8),
          Expanded(child: OutlinedButton(onPressed: () async {
            final picked = await showDatePicker(context: context, firstDate: DateTime(2020), lastDate: DateTime.now().add(const Duration(days: 365)), initialDate: to);
            if (picked != null) setState(() => to = picked);
          }, child: Text('To ${_day(to)}'))),
        ]),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          initialValue: purposeId,
          decoration: const InputDecoration(labelText: 'PURPOSE'),
          items: [
            const DropdownMenuItem(value: '', child: Text('Any purpose')),
            for (final purpose in purposes) DropdownMenuItem(value: '${purpose['id']}', child: Text('${purpose['name']}')),
          ],
          onChanged: (value) => setState(() => purposeId = value ?? ''),
        ),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          initialValue: status,
          decoration: const InputDecoration(labelText: 'STATUS'),
          items: const [
            DropdownMenuItem(value: '', child: Text('Any status')),
            DropdownMenuItem(value: 'EXPECTED', child: Text('Expected')),
            DropdownMenuItem(value: 'WAITING', child: Text('Waiting for the host')),
            DropdownMenuItem(value: 'REJECTED', child: Text('Rejected')),
            DropdownMenuItem(value: 'ON_SITE', child: Text('On site')),
            DropdownMenuItem(value: 'CHECKED_OUT', child: Text('Checked out')),
          ],
          onChanged: (value) => setState(() => status = value ?? ''),
        ),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: TextField(controller: hostQuery, decoration: labeledField('HOST', Icons.person_search_outlined))),
          const SizedBox(width: 8),
          FilledButton(onPressed: searchHosts, child: iconText(Icons.search, 'Search')),
        ]),
        if (hostName.isNotEmpty) Text('Selected: $hostName', style: const TextStyle(color: muted)),
        for (final host in hosts)
          ListTile(
            title: Text('${host['name']}'),
            subtitle: Text('${host['departmentName'] ?? ''}'),
            onTap: () => setState(() {
              hostId = '${host['id']}';
              hostName = '${host['name']}';
              hosts = [];
            }),
          ),
        const SizedBox(height: 8),
        FilledButton(onPressed: loading ? null : () => _load(1), child: Text(loading ? 'Loading…' : 'Apply')),
        const SizedBox(height: 8),
        OutlinedButton(
          onPressed: downloading ? null : downloadCsv,
          child: Text(downloading ? 'Downloading…' : 'Download CSV'),
        ),
        if (error.isNotEmpty) Text(error, style: const TextStyle(color: Color(0xFFE5304A))),
        for (final visit in visits)
          ListTile(
            title: Text('${visit['name']} · ${visit['registrationNo']}'),
            subtitle: Text('${visit['purpose']} · ${visit['hostName']} · ${visit['status']} · ${visit['approvalState'] ?? ''}'),
            trailing: visit['canDecide'] == true
                ? Wrap(
                    spacing: 4,
                    children: [
                      TextButton(onPressed: () => decide(visit, 'approve'), child: const Text('Approve')),
                      TextButton(onPressed: () => decide(visit, 'reject'), child: const Text('Reject')),
                    ],
                  )
                : null,
          ),
      ],
    );
  }
}

class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key, required this.api, required this.me});
  final VimanApi api;
  final Map<String, dynamic> me;

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  final text = <String, TextEditingController>{
    'adrenalinBaseUrl': TextEditingController(),
    'adrenalinCompanyId': TextEditingController(),
    'smsBaseUrl': TextEditingController(),
    'smsSenderId': TextEditingController(),
    'smsTemplateId': TextEditingController(),
    'smtpHost': TextEditingController(),
    'smtpPort': TextEditingController(),
    'smtpFrom': TextEditingController(),
    'smtpFrontDesk': TextEditingController(),
  };
  final secrets = <String, TextEditingController>{
    'adrenalinUsername': TextEditingController(),
    'adrenalinPassword': TextEditingController(),
    'smsUsername': TextEditingController(),
    'smsPassword': TextEditingController(),
    'smsApiKey': TextEditingController(),
    'smsClientId': TextEditingController(),
    'smtpUser': TextEditingController(),
    'smtpPassword': TextEditingController(),
  };
  Map<String, dynamic>? security;
  Map<String, dynamic>? integrations;
  var error = '';
  var notice = '';
  var busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final field in [...text.values, ...secrets.values]) {
      field.dispose();
    }
    super.dispose();
  }

  void _fill(Map<String, dynamic> data) {
    final adrenalin = data['adrenalin'] is Map ? data['adrenalin'] as Map : const {};
    final sms = data['sms'] is Map ? data['sms'] as Map : const {};
    final email = data['email'] is Map ? data['email'] as Map : const {};
    text['adrenalinBaseUrl']!.text = '${adrenalin['baseUrl'] ?? ''}';
    text['adrenalinCompanyId']!.text = '${adrenalin['companyId'] ?? ''}';
    text['smsBaseUrl']!.text = '${sms['baseUrl'] ?? ''}';
    text['smsSenderId']!.text = '${sms['senderId'] ?? ''}';
    text['smsTemplateId']!.text = '${sms['templateId'] ?? ''}';
    text['smtpHost']!.text = '${email['host'] ?? ''}';
    text['smtpPort']!.text = '${email['port'] ?? ''}';
    text['smtpFrom']!.text = '${email['from'] ?? ''}';
    text['smtpFrontDesk']!.text = '${email['frontDesk'] ?? ''}';
    for (final field in secrets.values) {
      field.clear();
    }
  }

  Future<void> _load() async {
    try {
      final nextSecurity = await widget.api.send('/settings/security');
      final nextIntegrations = await widget.api.send('/settings/integrations');
      setState(() {
        error = '';
        security = nextSecurity is Map ? Map<String, dynamic>.from(nextSecurity) : {};
        integrations = nextIntegrations is Map ? Map<String, dynamic>.from(nextIntegrations) : {};
        _fill(integrations!);
      });
    } catch (err) {
      setState(() => error = '$err');
    }
  }

  Future<void> toggleProof(bool enabled) async {
    setState(() => busy = true);
    try {
      final next = await widget.api.send('/settings/id-proof-view', method: 'PUT', body: {'enabled': enabled});
      setState(() {
        security = next is Map ? Map<String, dynamic>.from(next) : security;
        notice = enabled ? 'Decrypted ID proof details are visible to staff with visitor access.' : 'ID proof details stay masked for everyone.';
      });
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> migrate() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Run database migrations'),
        content: const Text('Apply pending database migrations on this server?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Run')),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => busy = true);
    try {
      final result = await widget.api.send('/settings/migrations/deploy', method: 'POST', body: {});
      setState(() {
        notice = result is Map ? '${result['message'] ?? 'Migrations finished.'}' : 'Migrations finished.';
        if (result is Map && result['security'] is Map) security = Map<String, dynamic>.from(result['security'] as Map);
      });
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> saveIntegrations() async {
    final body = <String, String>{for (final entry in text.entries) entry.key: entry.value.text.trim()};
    for (final entry in secrets.entries) {
      final value = entry.value.text;
      if (value.isNotEmpty) body[entry.key] = value;
    }
    setState(() => busy = true);
    try {
      final next = await widget.api.send('/settings/integrations', method: 'PUT', body: body);
      setState(() {
        error = '';
        notice = 'Settings saved.';
        integrations = next is Map ? Map<String, dynamic>.from(next) : integrations;
        if (integrations != null) _fill(integrations!);
      });
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> testEmail() async {
    setState(() => busy = true);
    try {
      final result = await widget.api.send('/settings/integrations/test-email', method: 'POST', body: {});
      setState(() => notice = 'Test email sent to ${result is Map ? result['sentTo'] : ''}. Check that inbox.');
    } catch (err) {
      setState(() => error = '$err');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final canUpdate = allows(widget.me, 'settings.update');
    final sec = security;
    final flags = integrations;
    final adrenalin = flags?['adrenalin'] is Map ? flags!['adrenalin'] as Map : const {};
    final sms = flags?['sms'] is Map ? flags!['sms'] as Map : const {};
    final email = flags?['email'] is Map ? flags!['email'] as Map : const {};
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text('Settings', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: ink)),
        if (error.isNotEmpty) Text(error, style: const TextStyle(color: Color(0xFFE5304A))),
        if (notice.isNotEmpty) Text(notice, style: const TextStyle(color: teal)),
        DeskCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Encryption configured: ${sec?['encryptionConfigured'] ?? ''}'),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: sec?['idProofViewDecrypted'] == true,
                onChanged: !canUpdate || busy ? null : toggleProof,
                title: const Text('Show decrypted ID proof number and name'),
              ),
              if (isSuperAdmin(widget.me))
                OutlinedButton(onPressed: busy ? null : migrate, child: const Text('Run database migrations')),
              if (sec?['lastMigration'] is Map) Text('Last migration: ${(sec!['lastMigration'] as Map)['message'] ?? ''}', style: const TextStyle(color: muted)),
            ],
          ),
        ),
        const Text('Integrations', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
        Text('Employee API user ${_flag(adrenalin['usernameSet'])}, password ${_flag(adrenalin['passwordSet'])}.', style: const TextStyle(color: muted)),
        Text('SMS user ${_flag(sms['usernameSet'])}, password ${_flag(sms['passwordSet'])}, key ${_flag(sms['apiKeySet'])}, client ${_flag(sms['clientIdSet'])}.', style: const TextStyle(color: muted)),
        Text('Mail user ${_flag(email['userSet'])}, password ${_flag(email['passwordSet'])}.', style: const TextStyle(color: muted)),
        for (final field in const [
          ('adrenalinBaseUrl', 'EMPLOYEE API URL'),
          ('adrenalinCompanyId', 'COMPANY ID'),
          ('smsBaseUrl', 'SMS URL'),
          ('smsSenderId', 'SMS SENDER'),
          ('smsTemplateId', 'SMS TEMPLATE'),
          ('smtpHost', 'MAIL HOST'),
          ('smtpPort', 'MAIL PORT'),
          ('smtpFrom', 'MAIL FROM'),
          ('smtpFrontDesk', 'FRONT DESK EMAIL'),
        ])
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: TextField(controller: text[field.$1], decoration: labeledField(field.$2, _settingIcon(field.$1)), enabled: canUpdate),
          ),
        if (canUpdate) ...[
          const SizedBox(height: 12),
          const Text('Leave a secret blank to keep the saved value.', style: TextStyle(color: muted)),
          for (final field in const [
            ('adrenalinUsername', 'EMPLOYEE API USERNAME'),
            ('adrenalinPassword', 'EMPLOYEE API PASSWORD'),
            ('smsUsername', 'SMS USERNAME'),
            ('smsPassword', 'SMS PASSWORD'),
            ('smsApiKey', 'SMS API KEY'),
            ('smsClientId', 'SMS CLIENT ID'),
            ('smtpUser', 'MAIL USERNAME'),
            ('smtpPassword', 'MAIL PASSWORD'),
          ])
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: TextField(controller: secrets[field.$1], obscureText: true, decoration: labeledField(field.$2, Icons.lock_outline)),
            ),
          const SizedBox(height: 12),
          FilledButton(onPressed: busy ? null : saveIntegrations, child: iconText(Icons.save_outlined, busy ? 'Saving…' : 'Save settings')),
          const SizedBox(height: 8),
          OutlinedButton(onPressed: busy ? null : testEmail, child: iconText(Icons.outgoing_mail, 'Send a test email')),
        ],
      ],
    );
  }
}

IconData _settingIcon(String key) {
  if (key.startsWith('smtp') || key.contains('Email') || key.contains('FrontDesk')) return Icons.mail_outline;
  if (key.startsWith('sms')) return Icons.sms_outlined;
  if (key.endsWith('Port')) return Icons.numbers;
  if (key.endsWith('Url') || key.endsWith('Host')) return Icons.link;
  return Icons.tune;
}

String _named(dynamic value, {String empty = '—'}) {
  if (value is Map && value['name'] != null) return '${value['name']}';
  return empty;
}

List<String> _ids(dynamic value) {
  if (value is List) return value.map((item) => '$item').toList();
  return [];
}

String _flag(dynamic set) => set == true ? 'set' : 'not set';
