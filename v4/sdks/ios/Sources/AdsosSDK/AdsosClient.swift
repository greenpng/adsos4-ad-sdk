import Foundation

/// AdsOS 4.0 iOS host SDK client.
/// Targets 4.0 endpoints: /v1/ad/request, /v1/events/batch, /v1/vast, /v1/vast/event,
/// /v1/reservations/release, /v1/public/ad-feedback, /v1/public/cmp/receipt with
/// server-signed tracker proofs (rid, exp, sig), strict consent propagation,
/// lifecycle state, passback rendering, and guarded deep-link fallback.
public final class AdsosClient {
    public struct Consent: Codable {
        public var region: String
        public var tcf: String?
        public var gpp: String?
        public var gppSid: String?
        public var ccpa: String?
        public var gpc: Bool?
        public var consentModeV2: [String: String]?
        public var piplConsent: Bool?
        public var piplCrossBorderConsent: Bool?
        public var coppaChildDirected: Bool?
        public var visitorAge: Int?
        public var purposeConsents: [String]?
        public var withdrawn: Bool
        public var denied: Bool

        public init(region: String = "NONE", tcf: String? = nil, gpp: String? = nil,
                    gppSid: String? = nil, ccpa: String? = nil, gpc: Bool? = nil,
                    consentModeV2: [String: String]? = nil, piplConsent: Bool? = nil,
                    piplCrossBorderConsent: Bool? = nil, coppaChildDirected: Bool? = nil,
                    visitorAge: Int? = nil, purposeConsents: [String]? = nil,
                    withdrawn: Bool = false, denied: Bool = false) {
            self.region = region
            self.tcf = tcf
            self.gpp = gpp
            self.gppSid = gppSid
            self.ccpa = ccpa
            self.gpc = gpc
            self.consentModeV2 = consentModeV2
            self.piplConsent = piplConsent
            self.piplCrossBorderConsent = piplCrossBorderConsent
            self.coppaChildDirected = coppaChildDirected
            self.visitorAge = visitorAge
            self.purposeConsents = purposeConsents
            self.withdrawn = withdrawn
            self.denied = denied
        }
    }

    public struct DeviceAttestation: Codable {
        public var kind: String
        public var token: String
        public var timestamp: Int64?
        public var app_id: String?
        public init(kind: String, token: String, timestamp: Int64? = nil, appId: String? = nil) {
            self.kind = kind
            self.token = token
            self.timestamp = timestamp
            self.app_id = appId
        }
    }

    public struct ComplianceDecision: Codable {
        public let matched_packs: [String]?
        public let matched_pack_versions: [String]?
        public let party_countries: [String]?
        public let privacy_mode: String?
        public let ad_label_required: Bool?
        public let ad_label_text: String?
        public let one_click_close_required: Bool?
        public let why_this_ad_required: Bool?
        public let why_this_ad_url: String?
        public let ai_generated: Bool?
        public let ai_disclosure_text: String?
        public let algorithm_filing_id: String?
        public let do_not_sell_link: Bool?
        public let data_residency_region: String?
        public let cross_border_consent_required: Bool?
    }

    public static let complianceI18nLabels: [String: [String: String]] = [
        "zh-CN": ["adLabel": "广告", "whyThisAd": "为什么看到此广告", "doNotSell": "请勿出售个人信息", "aiLabel": "由AI生成", "reportOrMute": "举报 / 屏蔽", "feedbackSubmitted": "已提交反馈", "closeAd": "关闭"],
        "zh-TW": ["adLabel": "廣告", "whyThisAd": "為什麼看到此廣告", "doNotSell": "請勿出售個人資訊", "aiLabel": "由AI生成", "reportOrMute": "檢舉 / 屏蔽", "feedbackSubmitted": "已提交回饋", "closeAd": "關閉"],
        "en": ["adLabel": "Sponsored", "whyThisAd": "Why this ad", "doNotSell": "Do Not Sell My Info", "aiLabel": "AI-generated", "reportOrMute": "Report / Mute", "feedbackSubmitted": "Feedback submitted", "closeAd": "Close"],
        "ja": ["adLabel": "広告", "whyThisAd": "この広告について", "doNotSell": "個人情報の販売を拒否", "aiLabel": "AI生成", "reportOrMute": "報告 / 非表示", "feedbackSubmitted": "送信しました", "closeAd": "閉じる"],
        "ko": ["adLabel": "광고", "whyThisAd": "이 광고 정보", "doNotSell": "개인정보 판매 거부", "aiLabel": "AI 생성", "reportOrMute": "신고 / 숨기기", "feedbackSubmitted": "제출됨", "closeAd": "닫기"],
        "es": ["adLabel": "Publicidad", "whyThisAd": "Por qué este anuncio", "doNotSell": "No vender mi información", "aiLabel": "Generado por IA", "reportOrMute": "Reportar / Silenciar", "feedbackSubmitted": "Enviado", "closeAd": "Cerrar"],
        "pt": ["adLabel": "Publicidade", "whyThisAd": "Por que este anúncio", "doNotSell": "Não vender minhas informações", "aiLabel": "Gerado por IA", "reportOrMute": "Denunciar / Silenciar", "feedbackSubmitted": "Enviado", "closeAd": "Fechar"],
        "ru": ["adLabel": "Реклама", "whyThisAd": "Почему эта реклама", "doNotSell": "Не продавать данные", "aiLabel": "Создано ИИ", "reportOrMute": "Пожаловаться / Скрыть", "feedbackSubmitted": "Отправлено", "closeAd": "Закрыть"],
        "de": ["adLabel": "Anzeige", "whyThisAd": "Warum diese Anzeige", "doNotSell": "Daten nicht verkaufen", "aiLabel": "KI-generiert", "reportOrMute": "Melden / Stummschalten", "feedbackSubmitted": "Gesendet", "closeAd": "Schließen"],
        "fr": ["adLabel": "Publicité", "whyThisAd": "Pourquoi cette publicité", "doNotSell": "Ne pas vendre mes infos", "aiLabel": "Généré par IA", "reportOrMute": "Signaler / Masquer", "feedbackSubmitted": "Envoyé", "closeAd": "Fermer"],
    ]

    public struct AdInput {
        public var brandId: String?
        public var siteId: String
        public var zoneId: String
        public var publisherId: String?
        public var deviceType: String
        public var language: String?
        public var width: Int?
        public var height: Int?
        public var geoCountry: String?
        public var attestation: DeviceAttestation?
        public var consent: Consent
        public var keywords: [String]?
        public var userKey: String?
        public var sessionId: String?

        public init(brandId: String? = nil, siteId: String, zoneId: String, publisherId: String? = nil,
                    deviceType: String = "mobile", language: String? = nil, width: Int? = nil,
                    height: Int? = nil, geoCountry: String? = nil, attestation: DeviceAttestation? = nil,
                    consent: Consent = Consent(),
                    keywords: [String]? = nil, userKey: String? = nil, sessionId: String? = nil) {
            self.brandId = brandId
            self.siteId = siteId
            self.zoneId = zoneId
            self.publisherId = publisherId
            self.deviceType = deviceType
            self.language = language
            self.width = width
            self.height = height
            self.geoCountry = geoCountry
            self.attestation = attestation
            self.consent = consent
            self.keywords = keywords
            self.userKey = userKey
            self.sessionId = sessionId
        }
    }

    public struct Decision: Codable {
        public let requestId: String?
        public let auctionId: String?
        public let campaignId: String
        public let creativeId: String
        public let billingModel: String?
        public let format: String?
        public let kind: String?
        public let html: String?
        public let imageUrl: String?
        public let videoUrl: String?
        public let bundleUrl: String?
        public let trackers: Trackers
        public let landingUrl: String?
        public let deepLinkUrl: String?
        public let compliance: ComplianceDecision?

        public struct Trackers: Codable {
            public let impression: String
            public let viewability: String
            public let click: String

            public init(impression: String, viewability: String, click: String) {
                self.impression = impression
                self.viewability = viewability
                self.click = click
            }
        }

        public init(requestId: String? = nil, auctionId: String? = nil, campaignId: String,
                    creativeId: String, billingModel: String? = nil, format: String? = nil,
                    kind: String? = nil, html: String? = nil, imageUrl: String? = nil,
                    videoUrl: String? = nil, bundleUrl: String? = nil, trackers: Trackers,
                    landingUrl: String? = nil, deepLinkUrl: String? = nil,
                    compliance: ComplianceDecision? = nil) {
            self.requestId = requestId
            self.auctionId = auctionId
            self.campaignId = campaignId
            self.creativeId = creativeId
            self.billingModel = billingModel
            self.format = format
            self.kind = kind
            self.html = html
            self.imageUrl = imageUrl
            self.videoUrl = videoUrl
            self.bundleUrl = bundleUrl
            self.trackers = trackers
            self.landingUrl = landingUrl
            self.deepLinkUrl = deepLinkUrl
            self.compliance = compliance
        }
    }

    public enum AdResult {
        case filled(Decision)
        case passback(html: String, width: Int, height: Int, reason: String)
        case noFill
    }

    private let endpoint: URL
    private let brandId: String
    private let session: URLSession
    private var isForeground: Bool = true

    public init(endpoint: URL, brandId: String = "", session: URLSession = .shared) {
        self.endpoint = endpoint
        self.brandId = brandId.trimmingCharacters(in: .whitespacesAndNewlines)
        self.session = session
    }

    public func onForeground() { isForeground = true }
    public func onBackground() { isForeground = false }

    private func resolveEffectiveBrand(_ overrideBrand: String? = nil) -> String {
        let cand = (overrideBrand ?? brandId).trimmingCharacters(in: .whitespacesAndNewlines)
        return cand
    }

    public static func sanitizePassbackHTML(_ html: String) -> String {
        var out = html.replacingOccurrences(of: "(?is)<script\\b[^>]*>[\\s\\S]*?</script>", with: "", options: .regularExpression)
        out = out.replacingOccurrences(of: "(?i)\\s+on[a-z]+\\s*=\\s*(\"[^\"]*\"|'[^']*'|[^\\s>]+)", with: "", options: .regularExpression)
        out = out.replacingOccurrences(of: "(?i)(javascript|vbscript)\\s*:", with: "about:blank#", options: .regularExpression)
        return out
    }

    public func requestAd(_ input: AdInput) async throws -> AdResult {
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        let requestId = "ios_\(String(now, radix: 36))_\(UUID().uuidString.prefix(8))"
        let effectiveBrand = resolveEffectiveBrand(input.brandId)

        struct Device: Codable { let type: String; var os: String = "ios"; var language: String?; var width: Int?; var height: Int?; var attestation: DeviceAttestation? }
        struct Geo: Codable { var country: String? }
        struct Body: Codable {
            let requestId: String
            let brand_id: String?
            let siteId: String
            let zoneId: String
            var publisherId: String?
            var userKey: String?
            var sessionId: String?
            let device: Device
            let geo: Geo
            let consent: Consent
            var keywords: [String]?
        }
        let body = Body(requestId: requestId, brand_id: effectiveBrand.isEmpty ? nil : effectiveBrand,
                        siteId: input.siteId, zoneId: input.zoneId,
                        publisherId: input.publisherId, userKey: input.userKey, sessionId: input.sessionId,
                        device: Device(type: input.deviceType, language: input.language, width: input.width, height: input.height, attestation: input.attestation),
                        geo: Geo(country: input.geoCountry), consent: input.consent, keywords: input.keywords)

        var req = URLRequest(url: endpoint.appendingPathComponent("/v1/ad/request"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        if !effectiveBrand.isEmpty {
            req.setValue(effectiveBrand, forHTTPHeaderField: "X-AdsOS-Brand-ID")
        }
        req.httpBody = try JSONEncoder().encode(body)

        let (data, response) = try await session.data(for: req)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 204 { return .noFill }
        guard status == 200 else { throw URLError(.badServerResponse) }

        if let rawObj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
            let decObj = rawObj["decision"] as? [String: Any]
            let isPassback = (rawObj["passback"] as? Bool == true) ||
                             (decObj?["passback"] as? Bool == true)
            let pbHtml = (rawObj["passback_html"] as? String) ??
                         (decObj?["passbackHtml"] as? String) ??
                         (decObj?["passback_html"] as? String) ?? ""
            let isFillFalse = (rawObj["fill"] as? Bool == false) || (decObj?["fill"] as? Bool == false)
            if isPassback || (isFillFalse && !pbHtml.isEmpty) {
                let w = (decObj?["width"] as? Int) ?? input.width ?? 300
                let h = (decObj?["height"] as? Int) ?? input.height ?? 250
                let reason = (rawObj["reason"] as? String) ?? (decObj?["reason"] as? String) ?? "no_fill"
                return .passback(html: Self.sanitizePassbackHTML(pbHtml), width: w, height: h, reason: reason)
            }
        }

        struct Wrapper: Codable { let decision: Decision? }
        let wrapper = try JSONDecoder().decode(Wrapper.self, from: data)
        guard let decision = wrapper.decision else { throw URLError(.cannotDecodeContentData) }
        return .filled(decision)
    }

    public func postEventsBatch(_ events: [[String: Any]]) async throws -> Int {
        var req = URLRequest(url: endpoint.appendingPathComponent("/v1/events/batch"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let effectiveBrand = resolveEffectiveBrand()
        if !effectiveBrand.isEmpty {
            req.setValue(effectiveBrand, forHTTPHeaderField: "X-AdsOS-Brand-ID")
        }
        req.httpBody = try JSONSerialization.data(withJSONObject: ["events": events])
        let (_, response) = try await session.data(for: req)
        return (response as? HTTPURLResponse)?.statusCode ?? 0
    }

    public func vastURL(siteId: String, zoneId: String, placement: String = "in_stream") -> URL? {
        var comp = URLComponents(url: endpoint.appendingPathComponent("/v1/vast"), resolvingAgainstBaseURL: false)
        var items = [
            URLQueryItem(name: "site", value: siteId),
            URLQueryItem(name: "zone", value: zoneId),
            URLQueryItem(name: "placement", value: placement),
        ]
        let effectiveBrand = resolveEffectiveBrand()
        if !effectiveBrand.isEmpty {
            items.append(URLQueryItem(name: "brand_id", value: effectiveBrand))
        }
        comp?.queryItems = items
        return comp?.url
    }

    public func parseProof(_ trackerURL: String) -> (rid: String, exp: String, sig: String) {
        guard let comp = URLComponents(string: trackerURL), let items = comp.queryItems else {
            return ("", "", "")
        }
        let lookup = Dictionary(uniqueKeysWithValues: items.map { ($0.name, $0.value ?? "") })
        return (lookup["rid"] ?? "", lookup["exp"] ?? "", lookup["sig"] ?? "")
    }

    public func trackImpression(_ decision: Decision, rendered: Bool = true) async throws -> Int {
        let proof = parseProof(decision.trackers.impression)
        return try await postEventsBatch([[
            "request_id": proof.rid,
            "event_type": "impression",
            "exp": proof.exp,
            "sig": proof.sig,
            "rendered": rendered,
        ]])
    }

    public func trackViewability(_ decision: Decision, visibleRatioBps: Int, continuousVisibleMs: Int, pageVisible: Bool? = nil) async throws -> Int {
        let proof = parseProof(decision.trackers.viewability)
        return try await postEventsBatch([[
            "request_id": proof.rid,
            "event_type": "viewability",
            "exp": proof.exp,
            "sig": proof.sig,
            "visible_ratio_bps": visibleRatioBps,
            "continuous_visible_ms": continuousVisibleMs,
            "page_visible": pageVisible ?? isForeground,
            "occluded": false,
        ]])
    }

    public func trackClick(_ decision: Decision, timeToClickMs: Int64 = 0, visibleRatioBps: Int = 10000, pageVisible: Bool? = nil) async throws -> Int {
        let proof = parseProof(decision.trackers.click)
        return try await postEventsBatch([[
            "request_id": proof.rid,
            "event_type": "click",
            "exp": proof.exp,
            "sig": proof.sig,
            "time_to_click_ms": timeToClickMs,
            "visible_ratio_bps": visibleRatioBps,
            "page_visible": pageVisible ?? isForeground,
        ]])
    }

    public func reportAdFeedback(
        decision: Decision?,
        reasonCode: String = "misleading",
        action: String = "report",
        comment: String = "",
        pageURL: String = "",
        userKey: String = "",
        siteId: String = "",
        zoneId: String = "",
        publisherId: String = "",
        overrideBrandId: String? = nil
    ) async throws -> Int {
        let effectiveBrand = resolveEffectiveBrand(overrideBrandId)
        var payload: [String: Any] = [
            "request_id": decision?.requestId ?? "",
            "campaign_id": decision?.campaignId ?? "",
            "creative_id": decision?.creativeId ?? "",
            "site_id": siteId,
            "zone_id": zoneId,
            "publisher_id": publisherId,
            "reason_code": reasonCode,
            "action": action,
        ]
        if !effectiveBrand.isEmpty { payload["brand_id"] = effectiveBrand }
        if !comment.isEmpty { payload["comment"] = comment }
        if !pageURL.isEmpty { payload["page_url"] = pageURL }
        if !userKey.isEmpty { payload["user_key"] = userKey }

        var req = URLRequest(url: endpoint.appendingPathComponent("/v1/public/ad-feedback"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !effectiveBrand.isEmpty {
            req.setValue(effectiveBrand, forHTTPHeaderField: "X-AdsOS-Brand-ID")
        }
        req.httpBody = try JSONSerialization.data(withJSONObject: payload)
        let (_, response) = try await session.data(for: req)
        return (response as? HTTPURLResponse)?.statusCode ?? 0
    }

    public func submitCmpReceipt(
        siteId: String,
        consentMode: String,
        region: String = "NONE",
        gdprApplies: Bool = false,
        tcfString: String = "",
        usPrivacy: String = "",
        gppString: String = "",
        userKey: String = "",
        zoneId: String = "",
        cmpVendor: String = "",
        receiptId: String = "",
        overrideBrandId: String? = nil
    ) async throws -> Int {
        let effectiveBrand = resolveEffectiveBrand(overrideBrandId)
        var payload: [String: Any] = [
            "site_id": siteId,
            "consent_mode": consentMode,
            "region": region,
            "gdpr_applies": gdprApplies,
        ]
        if !effectiveBrand.isEmpty { payload["brand_id"] = effectiveBrand }
        if !receiptId.isEmpty { payload["receipt_id"] = receiptId }
        if !zoneId.isEmpty { payload["zone_id"] = zoneId }
        if !userKey.isEmpty { payload["user_key"] = userKey }
        if !cmpVendor.isEmpty { payload["cmp_vendor"] = cmpVendor }
        if !tcfString.isEmpty { payload["tcf_string"] = tcfString }
        if !usPrivacy.isEmpty { payload["us_privacy"] = usPrivacy }
        if !gppString.isEmpty { payload["gpp_string"] = gppString }

        var req = URLRequest(url: endpoint.appendingPathComponent("/v1/public/cmp/receipt"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !effectiveBrand.isEmpty {
            req.setValue(effectiveBrand, forHTTPHeaderField: "X-AdsOS-Brand-ID")
        }
        req.httpBody = try JSONSerialization.data(withJSONObject: payload)
        let (_, response) = try await session.data(for: req)
        return (response as? HTTPURLResponse)?.statusCode ?? 0
    }

    public func releaseOnNoRender(_ decision: Decision, reason: String = "no_render") async throws -> Int {
        let proof = parseProof(decision.trackers.impression)
        var req = URLRequest(url: endpoint.appendingPathComponent("/v1/reservations/release"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let effectiveBrand = resolveEffectiveBrand()
        if !effectiveBrand.isEmpty {
            req.setValue(effectiveBrand, forHTTPHeaderField: "X-AdsOS-Brand-ID")
        }
        req.httpBody = try JSONSerialization.data(withJSONObject: [
            "request_id": proof.rid,
            "exp": proof.exp,
            "sig": proof.sig,
            "reason": reason,
        ])
        let (_, response) = try await session.data(for: req)
        return (response as? HTTPURLResponse)?.statusCode ?? 0
    }

    public func resolveSafeLanding(_ decision: Decision) -> URL? {
        let candidate = decision.deepLinkUrl ?? decision.landingUrl ?? ""
        let lower = candidate.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if lower.hasPrefix("javascript:") || lower.hasPrefix("data:") || lower.hasPrefix("vbscript:") || lower.hasPrefix("//") {
            if let fallback = decision.landingUrl, fallback.hasPrefix("https://") || fallback.hasPrefix("http://") {
                return URL(string: fallback)
            }
            return nil
        }
        return URL(string: candidate)
    }

    public func requestAttestationChallenge(publisherId: String, appId: String, keyId: String) async throws -> String {
        var req = URLRequest(url: endpoint.appendingPathComponent("/v1/attestation/challenge"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: [
            "platform": "ios",
            "publisher_id": publisherId,
            "app_id": appId,
            "key_id": keyId,
        ])
        let (data, _) = try await session.data(for: req)
        let obj = (try JSONSerialization.jsonObject(with: data)) as? [String: Any]
        return (obj?["nonce_id"] as? String) ?? ""
    }

    public func verifyAppAttest(publisherId: String, appId: String, keyId: String, nonceId: String, counter: Int64, token: String) async throws -> Int {
        var req = URLRequest(url: endpoint.appendingPathComponent("/v1/attestation/verify"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: [
            "platform": "ios",
            "publisher_id": publisherId,
            "app_id": appId,
            "key_id": keyId,
            "nonce_id": nonceId,
            "counter": counter,
            "token": token,
        ])
        let (_, response) = try await session.data(for: req)
        return (response as? HTTPURLResponse)?.statusCode ?? 0
    }

    public func sendGameHeartbeat(_ decision: Decision, counterValid: Bool = true, appIdMatch: Bool = true) async throws -> Int {
        let proof = parseProof(decision.trackers.viewability)
        return try await postEventsBatch([[
            "request_id": proof.rid,
            "event_type": "viewability",
            "exp": proof.exp,
            "sig": proof.sig,
            "publisher_type": "in_game",
            "visible_ratio_bps": 10000,
            "continuous_visible_ms": 1000,
            "page_visible": isForeground,
            "type_signals": [
                "app_attest": [
                    "verified": counterValid && appIdMatch,
                    "counter_valid": counterValid,
                    "risk_metric": 0,
                    "app_id_match": appIdMatch,
                ]
            ],
        ]])
    }
}
