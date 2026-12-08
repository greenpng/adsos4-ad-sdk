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
  final String brandId;
  bool _foreground = true;

  AdsosClient({required this.endpoint, this.requestIdPrefix = 'flt', this.brandId = 'br_default'});

  static const Map<String, Map<String, String>> complianceI18nLabels = {
    'zh-CN': {'adLabel': '广告', 'whyThisAd': '为什么看到此广告', 'doNotSell': '请勿出售个人信息', 'aiLabel': '由AI生成'},
    'zh-TW': {'adLabel': '廣告', 'whyThisAd': '為什麼看到此廣告', 'doNotSell': '請勿出售個人資訊', 'aiLabel': '由AI生成'},
    'en': {'adLabel': 'Sponsored', 'whyThisAd': 'Why this ad', 'doNotSell': 'Do Not Sell My Info', 'aiLabel': 'AI-generated'},
    'ja': {'adLabel': '広告', 'whyThisAd': 'この広告について', 'doNotSell': '個人情報の販売を拒否', 'aiLabel': 'AI生成'},
    'ko': {'adLabel': '광고', 'whyThisAd': '이 광고 정보', 'doNotSell': '개인정보 판매 거부', 'aiLabel': 'AI 생성'},
    'es': {'adLabel': 'Publicidad', 'whyThisAd': 'Por qué este anuncio', 'doNotSell': 'No vender mi información', 'aiLabel': 'Generado por IA'},
    'pt': {'adLabel': 'Publicidade', 'whyThisAd': 'Por que este anúncio', 'doNotSell': 'Não vender minhas informações', 'aiLabel': 'Gerado por IA'},
    'ru': {'adLabel': 'Реклама', 'whyThisAd': 'Почему эта реклама', 'doNotSell': 'Не продавать данные', 'aiLabel': 'Создано ИИ'},
    'de': {'adLabel': 'Anzeige', 'whyThisAd': 'Warum diese Anzeige', 'doNotSell': 'Daten nicht verkaufen', 'aiLabel': 'KI-generiert'},
    'fr': {'adLabel': 'Publicité', 'whyThisAd': 'Pourquoi cette publicité', 'doNotSell': 'Ne pas vendre mes infos', 'aiLabel': 'Généré par IA'},
  };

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
    Map<String, String>? consentModeV2,
    bool? piplConsent,
    bool? piplCrossBorderConsent,
    bool coppaChildDirected = false,
    int? visitorAge,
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
    if (consentModeV2 != null) c['consentModeV2'] = consentModeV2;
    if (piplConsent != null) c['piplConsent'] = piplConsent;
    if (piplCrossBorderConsent != null) c['piplCrossBorderConsent'] = piplCrossBorderConsent;
    if (coppaChildDirected) c['coppaChildDirected'] = true;
    if (visitorAge != null && visitorAge > 0) c['visitorAge'] = visitorAge;
    if (purposeConsents != null) c['purposeConsents'] = purposeConsents;
    return c;
  }

  Future<Map<String, dynamic>?> requestAd({
    String? requestBrandId,
    required String siteId,
    required String zoneId,
    String? publisherId,
    required String deviceType,
    String? language,
    int? width,
    int? height,
    String? geoCountry,
    Map<String, dynamic>? attestation,
    required Map<String, dynamic> consent,
    List<String>? keywords,
    String? userKey,
    String? sessionId,
  }) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    final rnd = Random().nextInt(0xFFFFFFFF).toRadixString(36);
    final effectiveBrand = requestBrandId ?? brandId;
    final payload = <String, dynamic>{
      'requestId': '${requestIdPrefix}_${now.toRadixString(36)}_$rnd',
      'brand_id': effectiveBrand,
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
        if (attestation != null) 'attestation': attestation,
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
      req.headers.set('X-AdsOS-Brand-ID', effectiveBrand);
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
