import 'package:flutter_test/flutter_test.dart';
import 'package:viman/api.dart';

void main() {
  test('API address is an http(s) origin, or that origin plus /backend', () {
    expect(isApiOrigin('https://api.example.com'), isTrue);
    expect(isApiOrigin('http://127.0.0.1:4000'), isTrue);
    expect(isApiOrigin('http://10.1.1.16:4000'), isTrue);
    expect(normalizeApiOrigin('https://api.example.com/'), 'https://api.example.com');
    expect(normalizeApiOrigin('https://api.example.com/backend'), 'https://api.example.com/backend');
    expect(normalizeApiOrigin('https://viman.refexone.com'), 'https://viman.refexone.com/backend');
    expect(normalizeApiOrigin('https://viman.refexone.com/backend'), 'https://viman.refexone.com/backend');
    expect(isApiOrigin('https://api.example.com/backend'), isTrue);
    expect(isApiOrigin('https://api.example.com/api'), isFalse);
    expect(isApiOrigin('ftp://api.example.com'), isFalse);
    expect(isApiOrigin(''), isFalse);
  });
}
