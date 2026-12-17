class DialCountry {
  const DialCountry(this.dial, this.label, {required this.minLen, required this.maxLen});
  final String dial;
  final String label;
  final int minLen;
  final int maxLen;
}

const dialCountries = <DialCountry>[
  DialCountry('91', 'India (+91)', minLen: 10, maxLen: 10),
  DialCountry('971', 'UAE (+971)', minLen: 8, maxLen: 9),
  DialCountry('966', 'Saudi Arabia (+966)', minLen: 8, maxLen: 9),
  DialCountry('974', 'Qatar (+974)', minLen: 8, maxLen: 8),
  DialCountry('968', 'Oman (+968)', minLen: 8, maxLen: 8),
  DialCountry('965', 'Kuwait (+965)', minLen: 8, maxLen: 8),
  DialCountry('973', 'Bahrain (+973)', minLen: 8, maxLen: 8),
  DialCountry('65', 'Singapore (+65)', minLen: 8, maxLen: 8),
  DialCountry('60', 'Malaysia (+60)', minLen: 9, maxLen: 10),
  DialCountry('94', 'Sri Lanka (+94)', minLen: 9, maxLen: 9),
  DialCountry('880', 'Bangladesh (+880)', minLen: 10, maxLen: 10),
  DialCountry('977', 'Nepal (+977)', minLen: 10, maxLen: 10),
  DialCountry('1', 'USA / Canada (+1)', minLen: 10, maxLen: 10),
  DialCountry('44', 'United Kingdom (+44)', minLen: 10, maxLen: 10),
  DialCountry('61', 'Australia (+61)', minLen: 9, maxLen: 9),
  DialCountry('49', 'Germany (+49)', minLen: 10, maxLen: 11),
  DialCountry('33', 'France (+33)', minLen: 9, maxLen: 9),
  DialCountry('63', 'Philippines (+63)', minLen: 10, maxLen: 10),
  DialCountry('62', 'Indonesia (+62)', minLen: 9, maxLen: 12),
  DialCountry('66', 'Thailand (+66)', minLen: 9, maxLen: 9),
  DialCountry('86', 'China (+86)', minLen: 11, maxLen: 11),
  DialCountry('81', 'Japan (+81)', minLen: 10, maxLen: 10),
  DialCountry('82', 'South Korea (+82)', minLen: 9, maxLen: 10),
  DialCountry('27', 'South Africa (+27)', minLen: 9, maxLen: 9),
  DialCountry('234', 'Nigeria (+234)', minLen: 10, maxLen: 10),
  DialCountry('254', 'Kenya (+254)', minLen: 9, maxLen: 9),
  DialCountry('20', 'Egypt (+20)', minLen: 10, maxLen: 10),
];

/// Empty when the national number matches that country. Otherwise a short message.
String? mobileError(String dial, String typed) {
  final country = dialCountries.where((item) => item.dial == dial).firstOrNull;
  if (country == null) return 'Enter a valid mobile number.';
  final trimmed = typed.trim();
  var national = trimmed.replaceAll(RegExp(r'\D'), '');
  if (trimmed.startsWith('+')) {
    if (!national.startsWith(dial) || national.length <= dial.length) return 'Enter a valid mobile number.';
    national = national.substring(dial.length);
  }
  if (national.length < country.minLen || national.length > country.maxLen) return 'Enter a valid mobile number.';
  if (dial == '91' && !RegExp(r'^[6-9]\d{9}$').hasMatch(national)) return 'Enter a valid mobile number.';
  return null;
}

/// India is stored as 10 digits. Every other country is stored as +dial and the national number.
String submitMobile(String dial, String typed) {
  final trimmed = typed.trim();
  if (trimmed.startsWith('+')) return trimmed;
  final digits = trimmed.replaceAll(RegExp(r'\D'), '');
  if (dial == '91') return digits;
  return '+$dial$digits';
}
