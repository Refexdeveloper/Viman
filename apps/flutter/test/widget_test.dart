import 'package:flutter_test/flutter_test.dart';
import 'package:viman/api.dart';

void main() {
  test('API address is an http(s) origin with no path', () {
    expect(isApiOrigin('https://api.example.com'), isTrue);
    expect(isApiOrigin('http://127.0.0.1:4000'), isTrue);
    expect(normalizeApiOrigin('https://api.example.com/'), 'https://api.example.com');
    expect(isApiOrigin('https://api.example.com/backend'), isFalse);
    expect(isApiOrigin('ftp://api.example.com'), isFalse);
    expect(isApiOrigin(''), isFalse);
  });
}
