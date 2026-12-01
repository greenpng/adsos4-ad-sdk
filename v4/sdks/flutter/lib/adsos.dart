import 'dart:convert';
import 'dart:io';
import 'dart:math';

/// AdsOS 4.0 Flutter host SDK client.
/// Targets 4.0 endpoints: /v1/ad/request, /v1/events/batch, /v1/vast, /v1/vast/event,
/// /v1/reservations/release with server-signed tracker proofs (rid, exp, sig),
/// strict consent propagation, lifecycle hooks, and guarded landing fallback.
class AdsosClient {
  final Uri endpoint;
  final String requestIdPrefix;
  bool _foreground = true;

  AdsosClient({required this.endpoint, this.requestIdPrefix = 'flt'});

  void onForeground() => _foreground = true;
  void onBackground() => _foreground = false;
  bool get isForeground => _foreground;

  Map<String, dynamic> consent(
    String region, {
    String? tcf,
    String? gpp,
    String? gppSid,
    String? ccpa,
    bool gpc = false,
    List<String>? purposeConsents,
    bool withdrawn = false,
    bool denied = false,
  }) {
    final c = <String, dynamic>{
      'region': region,
      'withdrawn': withdrawn,
      'denied': denied,
    };
    if (tcf != null) c['tcf'] = tcf;
    if (gpp != null) c['gpp'] = gpp;
    if (gppSid != null) c['gppSid'] = gppSid;
    if (ccpa != null) c['ccpa'] = ccpa;
    if (gpc) c['gpc'] = true;
    if (purposeConsents != null) c['purposeConsents'] = purposeConsents;
    return c;
  }

  Future<Map<String, dynamic>?> requestAd({
    required String siteId,
    required String zoneId,
    String? publisherId,
    required String deviceType,
    String? language,
    int? width,
    int? height,
    String? geoCountry,
    required Map<String, dynamic> consent,
    List<String>? keywords,
    String? userKey,
    String? sessionId,
  }) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    final rnd = Random().nextInt(0xFFFFFFFF).toRadixString(36);
    final payload = <String, dynamic>{
      'requestId': '${requestIdPrefix}_${now.toRadixString(36)}_$rnd',
      'siteId': siteId,
      'zoneId': zoneId,
      if (publisherId != null) 'publisherId': publisherId,
      if (userKey != null) 'userKey': userKey,
      if (sessionId != null) 'sessionId': sessionId,
      'device': {
        'type': deviceType,
        'os': Platform.operatingSystem,
        if (language != null) 'language': language,
        if (width != null) 'width': width,
        if (height != null) 'height': height,
      },
      'geo': {if (geoCountry != null) 'country': geoCountry},
      'consent': consent,
      if (keywords != null && keywords.isNotEmpty) 'keywords': keywords,
    };

    final client = HttpClient()..connectionTimeout = const Duration(seconds: 5);
    try {
      final req = await client.postUrl(endpoint.replace(path: '/v1/ad/request'));
      req.headers.contentType = ContentType.json;
      req.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
      req.write(jsonEncode(payload));
      final resp = await req.close();
      if (resp.statusCode == 204) return null;
      final text = await utf8.decoder.bind(resp).join();
      if (resp.statusCode != 200) {
        throw StateError('ad request failed: HTTP ${resp.statusCode}');
      }
      final decoded = jsonDecode(text) as Map<String, dynamic>;
      return decoded['decision'] as Map<String, dynamic>?;
    } finally {
      client.close();
    }
  }

  Future<int> postEventsBatch(List<Map<String, dynamic>> events) async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 5);
    try {
      final req = await client.postUrl(endpoint.replace(path: '/v1/events/batch'));
      req.headers.contentType = ContentType.json;
      req.write(jsonEncode({'events': events}));
      final resp = await req.close();
      await resp.drain<void>();
      return resp.statusCode;
    } finally {
      client.close();
    }
  }

  Uri buildVastUri({
    required String siteId,
    required String zoneId,
    String placement = 'in_stream',
    String consentRegion = 'NONE',
  }) {
    return endpoint.replace(
      path: '/v1/vast',
      queryParameters: {
        'site': siteId,
        'zone': zoneId,
        'placement': placement,
        'consent_region': consentRegion,
      },
    );
  }

  Map<String, String> parseProof(String trackerUrl) {
    final uri = Uri.parse(trackerUrl);
    return {
      'rid': uri.queryParameters['rid'] ?? '',
      'exp': uri.queryParameters['exp'] ?? '',
      'sig': uri.queryParameters['sig'] ?? '',
    };
  }

  Future<int> trackImpression(Map<String, dynamic> decision, {bool rendered = true}) async {
    final trackers = decision['trackers'] as Map<String, dynamic>? ?? const {};
    final proof = parseProof((trackers['impression'] ?? '') as String);
    return postEventsBatch([
      {
        'request_id': proof['rid'],
        'event_type': 'impression',
        'exp': proof['exp'],
        'sig': proof['sig'],
        'rendered': rendered,
      },
    ]);
  }

  Future<int> trackViewability(
    Map<String, dynamic> decision, {
    required int visibleRatioBps,
    required int continuousVisibleMs,
    bool? pageVisible,
  }) async {
    final trackers = decision['trackers'] as Map<String, dynamic>? ?? const {};
    final proof = parseProof((trackers['viewability'] ?? '') as String);
    return postEventsBatch([
      {
        'request_id': proof['rid'],
        'event_type': 'viewability',
        'exp': proof['exp'],
        'sig': proof['sig'],
        'visible_ratio_bps': visibleRatioBps,
        'continuous_visible_ms': continuousVisibleMs,
        'page_visible': pageVisible ?? _foreground,
        'occluded': false,
      },
    ]);
  }

  Future<int> releaseOnNoRender(Map<String, dynamic> decision, {String reason = 'no_render'}) async {
    final trackers = decision['trackers'] as Map<String, dynamic>? ?? const {};
    final proof = parseProof((trackers['impression'] ?? '') as String);
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 5);
    try {
      final req = await client.postUrl(endpoint.replace(path: '/v1/reservations/release'));
      req.headers.contentType = ContentType.json;
      req.write(jsonEncode({
        'request_id': proof['rid'],
        'exp': proof['exp'],
        'sig': proof['sig'],
        'reason': reason,
      }));
      final resp = await req.close();
      await resp.drain<void>();
      return resp.statusCode;
    } finally {
      client.close();
    }
  }

  Uri? resolveSafeLanding(Map<String, dynamic> decision) {
    final deepLink = (decision['deepLinkUrl'] as String? ?? '').trim();
    final landing = (decision['landingUrl'] as String? ?? '').trim();
    final candidate = deepLink.isNotEmpty ? deepLink : landing;
    final lower = candidate.toLowerCase();
    if (lower.startsWith('javascript:') ||
        lower.startsWith('data:') ||
        lower.startsWith('vbscript:') ||
        lower.startsWith('//')) {
      if (landing.startsWith('https://') || landing.startsWith('http://')) {
        return Uri.tryParse(landing);
      }
      return null;
    }
    return candidate.isEmpty ? null : Uri.tryParse(candidate);
  }
}
