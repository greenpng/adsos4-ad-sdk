import Foundation

/// AdsOS 4.0 iOS host SDK client.
/// Targets 4.0 endpoints: /v1/ad/request, /v1/events/batch, /v1/vast, /v1/vast/event,
/// /v1/reservations/release with server-signed tracker proofs (rid, exp, sig),
/// strict consent propagation, lifecycle state, and guarded deep-link fallback.
public final class AdsosClient {
    public struct Consent: Codable {
        public var region: String
        public var tcf: String?
        public var gpp: String?
        public var gppSid: String?
        public var ccpa: String?
        public var gpc: Bool?
        public var purposeConsents: [String]?
        public var withdrawn: Bool
        public var denied: Bool

        public init(region: String = "NONE", tcf: String? = nil, gpp: String? = nil,
                    gppSid: String? = nil, ccpa: String? = nil, gpc: Bool? = nil,
                    purposeConsents: [String]? = nil,
                    withdrawn: Bool = false, denied: Bool = false) {
            self.region = region
            self.tcf = tcf
            self.gpp = gpp
            self.gppSid = gppSid
            self.ccpa = ccpa
            self.gpc = gpc
            self.purposeConsents = purposeConsents
            self.withdrawn = withdrawn
            self.denied = denied
        }
    }

    public struct AdInput {
        public var siteId: String
        public var zoneId: String
        public var publisherId: String?
        public var deviceType: String
        public var language: String?
        public var width: Int?
        public var height: Int?
        public var geoCountry: String?
        public var consent: Consent
        public var keywords: [String]?
        public var userKey: String?
        public var sessionId: String?

        public init(siteId: String, zoneId: String, publisherId: String? = nil,
                    deviceType: String = "mobile", language: String? = nil, width: Int? = nil,
                    height: Int? = nil, geoCountry: String? = nil, consent: Consent = Consent(),
                    keywords: [String]? = nil, userKey: String? = nil, sessionId: String? = nil) {
            self.siteId = siteId
            self.zoneId = zoneId
            self.publisherId = publisherId
            self.deviceType = deviceType
            self.language = language
            self.width = width
            self.height = height
            self.geoCountry = geoCountry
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

        public struct Trackers: Codable {
            public let impression: String
            public let viewability: String
            public let click: String
        }
    }

    public enum AdResult {
        case filled(Decision)
        case noFill
    }

    private let endpoint: URL
    private let session: URLSession
    private var isForeground: Bool = true

    public init(endpoint: URL, session: URLSession = .shared) {
        self.endpoint = endpoint
        self.session = session
    }

    public func onForeground() { isForeground = true }
    public func onBackground() { isForeground = false }

    public func requestAd(_ input: AdInput) async throws -> AdResult {
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        let requestId = "ios_\(String(now, radix: 36))_\(UUID().uuidString.prefix(8))"

        struct Device: Codable { let type: String; var os: String = "ios"; var language: String?; var width: Int?; var height: Int? }
        struct Geo: Codable { var country: String? }
        struct Body: Codable {
            let requestId: String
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
        let body = Body(requestId: requestId, siteId: input.siteId, zoneId: input.zoneId,
                        publisherId: input.publisherId, userKey: input.userKey, sessionId: input.sessionId,
                        device: Device(type: input.deviceType, language: input.language, width: input.width, height: input.height),
                        geo: Geo(country: input.geoCountry), consent: input.consent, keywords: input.keywords)

        var req = URLRequest(url: endpoint.appendingPathComponent("/v1/ad/request"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        req.httpBody = try JSONEncoder().encode(body)

        let (data, response) = try await session.data(for: req)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 204 { return .noFill }
        guard status == 200 else { throw URLError(.badServerResponse) }

        struct Wrapper: Codable { let decision: Decision? }
        let wrapper = try JSONDecoder().decode(Wrapper.self, from: data)
        guard let decision = wrapper.decision else { throw URLError(.cannotDecodeContentData) }
        return .filled(decision)
    }

    public func postEventsBatch(_ events: [[String: Any]]) async throws -> Int {
        var req = URLRequest(url: endpoint.appendingPathComponent("/v1/events/batch"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: ["events": events])
        let (_, response) = try await session.data(for: req)
        return (response as? HTTPURLResponse)?.statusCode ?? 0
    }

    public func vastURL(siteId: String, zoneId: String, placement: String = "in_stream") -> URL? {
        var comp = URLComponents(url: endpoint.appendingPathComponent("/v1/vast"), resolvingAgainstBaseURL: false)
        comp?.queryItems = [
            URLQueryItem(name: "site", value: siteId),
            URLQueryItem(name: "zone", value: zoneId),
            URLQueryItem(name: "placement", value: placement),
        ]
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

    public func releaseOnNoRender(_ decision: Decision, reason: String = "no_render") async throws -> Int {
        let proof = parseProof(decision.trackers.impression)
        var req = URLRequest(url: endpoint.appendingPathComponent("/v1/reservations/release"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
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
