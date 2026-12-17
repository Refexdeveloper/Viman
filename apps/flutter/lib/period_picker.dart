import 'package:flutter/material.dart';

import 'theme.dart';

class DeskPeriod {
  const DeskPeriod({required this.from, required this.to, required this.label});

  final DateTime from;
  final DateTime to;
  final String label;

  String get fromIso => isoDay(from);
  String get toIso => isoDay(to);

  static DeskPeriod currentFinancialYear([DateTime? now]) {
    final today = dateOnly(now ?? DateTime.now());
    final startYear = today.month >= 4 ? today.year : today.year - 1;
    return DeskPeriod(from: DateTime(startYear, 4, 1), to: today, label: fyLabel(startYear));
  }

  static DeskPeriod today([DateTime? now]) {
    final day = dateOnly(now ?? DateTime.now());
    return DeskPeriod(from: day, to: day, label: 'Today');
  }

  static DeskPeriod monthToDate([DateTime? now]) {
    final day = dateOnly(now ?? DateTime.now());
    return DeskPeriod(from: DateTime(day.year, day.month, 1), to: day, label: '${_monthsLong[day.month - 1]} ${day.year}');
  }

  static DeskPeriod quarterToDate([DateTime? now]) {
    final day = dateOnly(now ?? DateTime.now());
    final startMonth = ((day.month - 1) ~/ 3) * 3 + 1;
    final quarter = ((startMonth - 1) ~/ 3) + 1;
    return DeskPeriod(from: DateTime(day.year, startMonth, 1), to: day, label: 'Q$quarter ${day.year}');
  }
}

String isoDay(DateTime date) {
  final local = dateOnly(date);
  final month = local.month.toString().padLeft(2, '0');
  final day = local.day.toString().padLeft(2, '0');
  return '${local.year}-$month-$day';
}

DateTime dateOnly(DateTime date) => DateTime(date.year, date.month, date.day);

String fyLabel(int startYear) => 'FY $startYear-${'${startYear + 1}'.substring(2)}';

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const _monthsLong = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

String shortDay(DateTime date) => '${date.day} ${_months[date.month - 1]} ${date.year}';

enum _Preset { today, mtd, qtd, fy }

enum _View { weekly, monthly, year, custom }

/// Period control for the right side of the dashboard greeting.
class DeskPeriodField extends StatelessWidget {
  const DeskPeriodField({super.key, required this.value, required this.onChanged});

  final DeskPeriod value;
  final ValueChanged<DeskPeriod> onChanged;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      elevation: 3,
      shadowColor: const Color(0x14000000),
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () async {
          final next = await showDialog<DeskPeriod>(
            context: context,
            builder: (_) => _PeriodDialog(initial: value),
          );
          if (next != null) onChanged(next);
        },
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 12, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('PERIOD', style: TextStyle(fontSize: 11, letterSpacing: 0.8, fontWeight: FontWeight.w700, color: muted)),
              const SizedBox(height: 8),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.calendar_today_outlined, size: 18, color: ink),
                  const SizedBox(width: 8),
                  Text(value.label, style: const TextStyle(fontWeight: FontWeight.w600, color: ink)),
                  const SizedBox(width: 10),
                  const Icon(Icons.expand_more, size: 18, color: muted),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class DeskPeriodButton extends StatelessWidget {
  const DeskPeriodButton({super.key, required this.value, required this.onChanged});

  final DeskPeriod value;
  final ValueChanged<DeskPeriod> onChanged;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      style: OutlinedButton.styleFrom(
        foregroundColor: ink,
        backgroundColor: Colors.white,
        side: const BorderSide(color: line),
        shape: const StadiumBorder(),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      ),
      onPressed: () async {
        final next = await showDialog<DeskPeriod>(
          context: context,
          builder: (_) => _PeriodDialog(initial: value),
        );
        if (next != null) onChanged(next);
      },
      icon: const Icon(Icons.calendar_today_outlined, size: 16, color: muted),
      label: Text(value.label),
    );
  }
}

class _PeriodDialog extends StatefulWidget {
  const _PeriodDialog({required this.initial});
  final DeskPeriod initial;

  @override
  State<_PeriodDialog> createState() => _PeriodDialogState();
}

class _PeriodDialogState extends State<_PeriodDialog> {
  late DeskPeriod current = widget.initial;
  var view = _View.year;
  late DateTime customFrom = widget.initial.from;
  late DateTime customTo = widget.initial.to;
  var customError = '';

  DateTime get today => dateOnly(DateTime.now());

  _Preset? get preset {
    if (!dateOnly(current.to).isAtSameMomentAs(today)) return null;
    final from = dateOnly(current.from);
    if (from.isAtSameMomentAs(today)) return _Preset.today;
    if (from.isAtSameMomentAs(DateTime(today.year, today.month, 1))) return _Preset.mtd;
    final quarterStart = DateTime(today.year, ((today.month - 1) ~/ 3) * 3 + 1, 1);
    if (from.isAtSameMomentAs(quarterStart)) return _Preset.qtd;
    final fyStart = DateTime(today.month >= 4 ? today.year : today.year - 1, 4, 1);
    if (from.isAtSameMomentAs(fyStart)) return _Preset.fy;
    return null;
  }

  void choosePreset(_Preset next) {
    final day = today;
    if (next == _Preset.today) {
      setState(() {
        view = _View.custom;
        customFrom = day;
        customTo = day;
        customError = '';
        current = DeskPeriod(from: day, to: day, label: 'Today');
      });
      return;
    }
    if (next == _Preset.mtd) {
      final from = DateTime(day.year, day.month, 1);
      setState(() {
        view = _View.monthly;
        current = DeskPeriod(from: from, to: day, label: '${_monthsLong[day.month - 1]} ${day.year}');
      });
      return;
    }
    if (next == _Preset.qtd) {
      final from = DateTime(day.year, ((day.month - 1) ~/ 3) * 3 + 1, 1);
      setState(() {
        view = _View.custom;
        customFrom = from;
        customTo = day;
        customError = '';
        current = DeskPeriod(from: from, to: day, label: 'QTD');
      });
      return;
    }
    setState(() {
      view = _View.year;
      current = DeskPeriod.currentFinancialYear(day);
    });
  }

  Future<void> pickCustom(bool from) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: from ? customFrom : customTo,
      firstDate: DateTime(2020),
      lastDate: DateTime(today.year + 1, 12, 31),
    );
    if (picked == null) return;
    setState(() {
      if (from) {
        customFrom = dateOnly(picked);
      } else {
        customTo = dateOnly(picked);
      }
      customError = '';
    });
  }

  void applyCustom() {
    if (customTo.isBefore(customFrom)) {
      setState(() => customError = 'The to date must be on or after the from date.');
      return;
    }
    final label = customFrom == customTo ? shortDay(customFrom) : '${shortDay(customFrom)} – ${shortDay(customTo)}';
    Navigator.of(context).pop(DeskPeriod(from: customFrom, to: customTo, label: label));
  }

  @override
  Widget build(BuildContext context) {
    final choices = switch (view) {
      _View.monthly => _monthsBack(),
      _View.year => _yearsBack(),
      _View.weekly => _weeksBack(),
      _View.custom => const <_Choice>[],
    };
    return Dialog(
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440, maxHeight: 640),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('CHOOSE PERIOD TYPE', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 0.8, color: muted)),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final item in const [
                    (_Preset.today, 'Today'),
                    (_Preset.mtd, 'MTD'),
                    (_Preset.qtd, 'QTD'),
                    (_Preset.fy, 'This FY'),
                  ])
                    ChoiceChip(
                      label: Text(item.$2, style: const TextStyle(color: ink, fontWeight: FontWeight.w600)),
                      selected: preset == item.$1,
                      onSelected: (_) => choosePreset(item.$1),
                      color: const WidgetStatePropertyAll(Colors.white),
                      backgroundColor: Colors.white,
                      selectedColor: Colors.white,
                      checkmarkColor: ink,
                      side: BorderSide(color: preset == item.$1 ? ink : line),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(4),
                decoration: BoxDecoration(color: const Color(0xFFF4F4F5), borderRadius: BorderRadius.circular(999)),
                child: Row(
                  children: [
                    for (final item in const [
                      (_View.weekly, 'Weekly'),
                      (_View.monthly, 'Monthly'),
                      (_View.year, 'Year'),
                      (_View.custom, 'Custom'),
                    ])
                      Expanded(
                        child: ChoiceChip(
                          label: Center(child: Text(item.$2, style: const TextStyle(color: ink, fontWeight: FontWeight.w600))),
                          selected: view == item.$1,
                          onSelected: (_) => setState(() => view = item.$1),
                          color: const WidgetStatePropertyAll(Colors.white),
                          backgroundColor: Colors.white,
                          selectedColor: Colors.white,
                          checkmarkColor: ink,
                          side: BorderSide(color: view == item.$1 ? ink : line),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              if (view == _View.custom) ...[
                Row(
                  children: [
                    Expanded(child: _dateBox('From', customFrom, () => pickCustom(true))),
                    const SizedBox(width: 12),
                    Expanded(child: _dateBox('To', customTo, () => pickCustom(false))),
                  ],
                ),
                if (customError.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(customError, style: const TextStyle(color: Color(0xFFE11D48))),
                ],
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: ink),
                    onPressed: applyCustom,
                    child: const Text('Apply custom range'),
                  ),
                ),
              ] else
                Flexible(
                  child: ListView(
                    shrinkWrap: true,
                    children: [
                      if (view == _View.year)
                        const Padding(
                          padding: EdgeInsets.only(bottom: 8),
                          child: Text('Indian financial year · 1 April → 31 March next year', style: TextStyle(color: muted)),
                        ),
                      for (final item in choices)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Material(
                            color: Colors.white,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(16),
                              side: BorderSide(color: _same(item) ? const Color(0xFFCBD5E1) : line),
                            ),
                            child: ListTile(
                              title: Text(item.title, style: const TextStyle(fontWeight: FontWeight.w700, color: ink)),
                              subtitle: Text(item.subtitle),
                              trailing: _same(item) ? const Icon(Icons.check, color: ink) : null,
                              onTap: () => setState(() => current = DeskPeriod(from: item.from, to: item.to, label: item.label)),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(onPressed: () => Navigator.of(context).pop(current), child: const Text('Done')),
              ),
            ],
          ),
        ),
      ),
    );
  }

  bool _same(_Choice item) => dateOnly(current.from) == dateOnly(item.from) && dateOnly(current.to) == dateOnly(item.to);

  Widget _dateBox(String label, DateTime date, VoidCallback onTap) {
    final text = '${date.day.toString().padLeft(2, '0')}-${date.month.toString().padLeft(2, '0')}-${date.year}';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(fontWeight: FontWeight.w700, color: ink)),
        const SizedBox(height: 6),
        OutlinedButton.icon(
          onPressed: onTap,
          icon: const Icon(Icons.calendar_today_outlined, size: 16),
          label: Text(text),
        ),
      ],
    );
  }

  List<_Choice> _monthsBack() {
    return [
      for (var index = 0; index < 12; index++)
        () {
          final start = DateTime(today.year, today.month - index, 1);
          final last = DateTime(start.year, start.month + 1, 0);
          final currentMonth = index == 0;
          final to = currentMonth ? today : last;
          return _Choice(
            title: '${_monthsLong[start.month - 1]} ${start.year}',
            subtitle: currentMonth
                ? '1 ${_months[start.month - 1]} ${start.year} → Today'
                : '1 ${_months[start.month - 1]} ${start.year} → ${last.day} ${_months[start.month - 1]} ${start.year}',
            from: start,
            to: to,
            label: '${_monthsLong[start.month - 1]} ${start.year}',
          );
        }(),
    ];
  }

  List<_Choice> _yearsBack() {
    final startYear = today.month >= 4 ? today.year : today.year - 1;
    return [
      for (var index = 0; index < 6; index++)
        () {
          final start = startYear - index;
          final currentYear = index == 0;
          return _Choice(
            title: fyLabel(start),
            subtitle: currentYear ? '1 Apr $start → Today' : '1 Apr $start → 31 Mar ${start + 1}',
            from: DateTime(start, 4, 1),
            to: currentYear ? today : DateTime(start + 1, 3, 31),
            label: fyLabel(start),
          );
        }(),
    ];
  }

  List<_Choice> _weeksBack() {
    return [
      for (var index = 0; index < 8; index++)
        () {
          final end = today.subtract(Duration(days: index * 7));
          final weekday = (end.weekday + 6) % 7;
          final start = end.subtract(Duration(days: weekday));
          final weekEnd = start.add(const Duration(days: 6));
          final currentWeek = index == 0;
          return _Choice(
            title: currentWeek ? 'This week' : 'Week of ${shortDay(start)}',
            subtitle: currentWeek ? '${shortDay(start)} → Today' : '${shortDay(start)} → ${shortDay(weekEnd)}',
            from: start,
            to: currentWeek ? today : weekEnd,
            label: currentWeek ? 'This week' : '${shortDay(start)} – ${shortDay(weekEnd)}',
          );
        }(),
    ];
  }
}

class _Choice {
  const _Choice({required this.title, required this.subtitle, required this.from, required this.to, required this.label});
  final String title;
  final String subtitle;
  final DateTime from;
  final DateTime to;
  final String label;
}
