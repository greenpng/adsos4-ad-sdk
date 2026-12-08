package io.adsos.sdk

import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/**
 * AdsOS 4.0 Android host SDK client.
 * Targets 4.0 endpoints: /v1/ad/request, /v1/events/batch, /v1/vast, /v1/vast/event,
 * /v1/reservations/release with server-signed tracker proofs (rid, exp, sig),
 * strict consent propagation, and guarded deep-link fallback.
 */
class AdsosClient(
    private val endpoint: String,
    private val requestIdPrefix: String = "and",
    private val brandId: String = "br_default",
) {
    private val base = endpoint.trimEnd('/')

    data class DeviceAttestation(
        val kind: String,
        val token: String,
        val timestamp: Long? = null,
        val appId: String? = null,
    )

    data class ComplianceDecision(
        val matchedPacks: List<String> = emptyList(),
        val matchedPackVersions: List<String> = emptyList(),
        val partyCountries: List<String> = emptyList(),
        val privacyMode: String = "contextual_only",
        val adLabelRequired: Boolean = false,
        val adLabelText: String = "",
        val oneClickCloseRequired: Boolean = false,
        val whyThisAdRequired: Boolean = false,
        val whyThisAdUrl: String = "",
        val aiGenerated: Boolean = false,
        val aiDisclosureText: String = "",
        val algorithmFilingId: String = "",
        val doNotSellLink: Boolean = false,
        val dataResidencyRegion: String = "",
        val crossBorderConsentRequired: Boolean = false,
    )

    data class Consent(
        val region: String = "NONE",
        val tcf: String? = null,
        val gpp: String? = null,
        val gppSid: String? = null,
        val ccpa: String? = null,
        val gpc: Boolean = false,
        val consentModeV2: Map<String, String>? = null,
        val piplConsent: Boolean? = null,
        val piplCrossBorderConsent: Boolean? = null,
        val coppaChildDirected: Boolean = false,
        val visitorAge: Int? = null,
        val purposeConsents: List<String>? = null,
        val withdrawn: Boolean = false,
        val denied: Boolean = false,
    )

    data class AdInput(
        val brandId: String? = null,
        val siteId: String,
        val zoneId: String,
        val publisherId: String? = null,
        val deviceType: String = "mobile",
        val language: String? = null,
        val width: Int? = null,
        val height: Int? = null,
        val geoCountry: String? = null,
        val attestation: DeviceAttestation? = null,
        val consent: Consent = Consent(),
        val keywords: List<String>? = null,
        val userKey: String? = null,
        val sessionId: String? = null,
        val presentation: String? = null,
    )

    companion object {
        val COMPLIANCE_I18N_LABELS: Map<String, Map<String, String>> = mapOf(
            "zh-CN" to mapOf("adLabel" to "广告", "whyThisAd" to "为什么看到此广告", "doNotSell" to "请勿出售个人信息", "aiLabel" to "由AI生成"),
            "zh-TW" to mapOf("adLabel" to "廣告", "whyThisAd" to "為什麼看到此廣告", "doNotSell" to "請勿出售個人資訊", "aiLabel" to "由AI生成"),
            "en" to mapOf("adLabel" to "Sponsored", "whyThisAd" to "Why this ad", "doNotSell" to "Do Not Sell My Info", "aiLabel" to "AI-generated"),
            "ja" to mapOf("adLabel" to "広告", "whyThisAd" to "この広告について", "doNotSell" to "個人情報の販売を拒否", "aiLabel" to "AI生成"),
            "ko" to mapOf("adLabel" to "광고", "whyThisAd" to "이 광고 정보", "doNotSell" to "개인정보 판매 거부", "aiLabel" to "AI 생성"),
            "es" to mapOf("adLabel" to "Publicidad", "whyThisAd" to "Por qué este anuncio", "doNotSell" to "No vender mi información", "aiLabel" to "Generado por IA"),
            "pt" to mapOf("adLabel" to "Publicidade", "whyThisAd" to "Por que este anúncio", "doNotSell" to "Não vender minhas informações", "aiLabel" to "Gerado por IA"),
            "ru" to mapOf("adLabel" to "Реклама", "whyThisAd" to "Почему эта реклама", "doNotSell" to "Не продавать данные", "aiLabel" to "Создано ИИ"),
            "de" to mapOf("adLabel" to "Anzeige", "whyThisAd" to "Warum diese Anzeige", "doNotSell" to "Daten nicht verkaufen", "aiLabel" to "KI-generiert"),
            "fr" to mapOf("adLabel" to "Publicité", "whyThisAd" to "Pourquoi cette publicité", "doNotSell" to "Ne pas vendre mes infos", "aiLabel" to "Généré par IA"),
        )
    }

    data class TrackerProof(
        val rid: String,
        val exp: String,
        val sig: String,
    )

    data class Decision(
        val requestId: String,
        val auctionId: String,
        val campaignId: String,
        val creativeId: String,
        val billingModel: String,
        val format: String,
        val width: Int,
        val height: Int,
        val kind: String,
        val html: String?,
        val imageUrl: String?,
        val videoUrl: String?,
        val bundleUrl: String?,
        val impressionUrl: String,
        val viewabilityUrl: String,
        val clickUrl: String,
        val landingUrl: String,
        val deepLinkUrl: String?,
        val compliance: ComplianceDecision? = null,
    )

    sealed class AdResult {
        data class Filled(val decision: Decision) : AdResult()
        object NoFill : AdResult()
    }

    fun requestAd(input: AdInput): AdResult {
        val now = System.currentTimeMillis()
        val requestId = "${requestIdPrefix}_${now.toString(36)}_${UUID.randomUUID().toString().take(8)}"
        val body = JSONObject().apply {
            put("requestId", requestId)
            put("brand_id", input.brandId ?: brandId)
            put("siteId", input.siteId)
            put("zoneId", input.zoneId)
            input.publisherId?.let { put("publisherId", it) }
            input.userKey?.let { put("userKey", it) }
            input.sessionId?.let { put("sessionId", it) }
            input.presentation?.let { put("presentation", it) }
            put("device", JSONObject().apply {
                put("type", input.deviceType)
                put("os", "android")
                input.language?.let { put("language", it) }
                input.width?.let { put("width", it) }
                input.height?.let { put("height", it) }
                input.attestation?.let { att ->
                    put("attestation", JSONObject().apply {
                        put("kind", att.kind)
                        put("token", att.token)
                        att.timestamp?.let { put("timestamp", it) }
                        att.appId?.let { put("app_id", it) }
                    })
                }
            })
            put("geo", JSONObject().apply {
                input.geoCountry?.let { put("country", it) }
            })
            put("consent", JSONObject().apply {
                put("region", input.consent.region)
                input.consent.tcf?.let { put("tcf", it) }
                input.consent.gpp?.let { put("gpp", it) }
                input.consent.gppSid?.let { put("gppSid", it) }
                input.consent.ccpa?.let { put("ccpa", it) }
                if (input.consent.gpc) put("gpc", true)
                input.consent.consentModeV2?.let { cm -> put("consentModeV2", JSONObject(cm)) }
                input.consent.piplConsent?.let { put("piplConsent", it) }
                input.consent.piplCrossBorderConsent?.let { put("piplCrossBorderConsent", it) }
                if (input.consent.coppaChildDirected) put("coppaChildDirected", true)
                input.consent.visitorAge?.let { put("visitorAge", it) }
                if (!input.consent.purposeConsents.isNullOrEmpty()) {
                    put("purposeConsents", JSONArray(input.consent.purposeConsents))
                }
                put("withdrawn", input.consent.withdrawn)
                put("denied", input.consent.denied)
            })
            if (!input.keywords.isNullOrEmpty()) {
                put("keywords", JSONArray(input.keywords))
            }
        }

        val conn = URL("$base/v1/ad/request").openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 5_000
        conn.readTimeout = 10_000
        conn.setRequestProperty("Content-Type", "application/json")
        conn.setRequestProperty("Cache-Control", "no-store")
        conn.setRequestProperty("X-AdsOS-Brand-ID", input.brandId ?: brandId)
        conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        val status = conn.responseCode
        if (status == 204) {
            conn.disconnect()
            return AdResult.NoFill
        }
        val text = (if (status in 200..299) conn.inputStream else conn.errorStream)
            ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
        conn.disconnect()
        if (status != 200) {
            throw IllegalStateException("ad request failed: HTTP $status")
        }
        val root = JSONObject(text)
        val d = root.getJSONObject("decision")
        val trk = d.getJSONObject("trackers")
        val compObj = d.optJSONObject("compliance")
        val compliance = compObj?.let { parseCompliance(it) }
        return AdResult.Filled(
            Decision(
                requestId = d.optString("requestId", requestId),
                auctionId = d.optString("auctionId"),
                campaignId = d.getString("campaignId"),
                creativeId = d.getString("creativeId"),
                billingModel = d.optString("billingModel"),
                format = d.optString("format"),
                width = d.optInt("width"),
                height = d.optInt("height"),
                kind = d.optString("kind"),
                html = d.optString("html").takeIf { it.isNotEmpty() },
                imageUrl = d.optString("imageUrl").takeIf { it.isNotEmpty() },
                videoUrl = d.optString("videoUrl").takeIf { it.isNotEmpty() },
                bundleUrl = d.optString("bundleUrl").takeIf { it.isNotEmpty() },
                impressionUrl = absolute(trk.getString("impression")),
                viewabilityUrl = absolute(trk.getString("viewability")),
                clickUrl = absolute(trk.getString("click")),
                landingUrl = d.optString("landingUrl"),
                deepLinkUrl = d.optString("deepLinkUrl").takeIf { it.isNotEmpty() },
                compliance = compliance,
            ),
        )
    }

    private fun jsonStringList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        val out = ArrayList<String>(arr.length())
        for (i in 0 until arr.length()) {
            val s = arr.optString(i, "")
            if (s.isNotEmpty()) out.add(s)
        }
        return out
    }

    fun parseCompliance(obj: JSONObject): ComplianceDecision = ComplianceDecision(
        matchedPacks = jsonStringList(obj.optJSONArray("matched_packs")),
        matchedPackVersions = jsonStringList(obj.optJSONArray("matched_pack_versions")),
        partyCountries = jsonStringList(obj.optJSONArray("party_countries")),
        privacyMode = obj.optString("privacy_mode", "contextual_only"),
        adLabelRequired = obj.optBoolean("ad_label_required", false),
        adLabelText = obj.optString("ad_label_text", ""),
        oneClickCloseRequired = obj.optBoolean("one_click_close_required", false),
        whyThisAdRequired = obj.optBoolean("why_this_ad_required", false),
        whyThisAdUrl = obj.optString("why_this_ad_url", ""),
        aiGenerated = obj.optBoolean("ai_generated", false),
        aiDisclosureText = obj.optString("ai_disclosure_text", ""),
        algorithmFilingId = obj.optString("algorithm_filing_id", ""),
        doNotSellLink = obj.optBoolean("do_not_sell_link", false),
        dataResidencyRegion = obj.optString("data_residency_region", ""),
        crossBorderConsentRequired = obj.optBoolean("cross_border_consent_required", false),
    )

    fun resolveComplianceUiStrings(decision: Decision, locale: String = "en"): Map<String, String> {
        val pack = COMPLIANCE_I18N_LABELS[locale] ?: COMPLIANCE_I18N_LABELS["en"]!!
        val c = decision.compliance
        return mapOf(
            "adLabel" to (c?.adLabelText?.takeIf { it.isNotEmpty() } ?: pack["adLabel"] ?: "Sponsored"),
            "whyThisAd" to (pack["whyThisAd"] ?: "Why this ad"),
            "whyThisAdUrl" to (c?.whyThisAdUrl ?: ""),
            "doNotSell" to (pack["doNotSell"] ?: "Do Not Sell My Info"),
            "aiLabel" to (c?.aiDisclosureText?.takeIf { it.isNotEmpty() } ?: pack["aiLabel"] ?: "AI-generated"),
        )
    }

    fun buildVastUrl(siteId: String, zoneId: String, placement: String = "in_stream", consent: Consent = Consent()): String {
        val sb = StringBuilder("$base/v1/vast?site=$siteId&zone=$zoneId&placement=$placement&consent_region=${consent.region}")
        consent.tcf?.let { sb.append("&tcf=").append(Uri.encode(it)) }
        consent.gpp?.let { sb.append("&gpp=").append(Uri.encode(it)) }
        if (consent.withdrawn) sb.append("&consent_withdrawn=1")
        if (consent.denied) sb.append("&consent_denied=1")
        return sb.toString()
    }

    fun parseProof(trackerUrl: String): TrackerProof {
        val uri = Uri.parse(trackerUrl)
        return TrackerProof(
            rid = uri.getQueryParameter("rid") ?: "",
            exp = uri.getQueryParameter("exp") ?: "",
            sig = uri.getQueryParameter("sig") ?: "",
        )
    }

    fun postEventsBatch(events: List<JSONObject>): Int {
        val payload = JSONObject().apply { put("events", JSONArray(events)) }
        val conn = URL("$base/v1/events/batch").openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 5_000
        conn.readTimeout = 10_000
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        conn.disconnect()
        return code
    }

    fun trackImpression(decision: Decision, rendered: Boolean = true): Int {
        val proof = parseProof(decision.impressionUrl)
        return postEventsBatch(
            listOf(
                JSONObject().apply {
                    put("request_id", proof.rid)
                    put("event_type", "impression")
                    put("exp", proof.exp)
                    put("sig", proof.sig)
                    put("rendered", rendered)
                },
            ),
        )
    }

    fun trackViewability(
        decision: Decision,
        visibleRatioBps: Int,
        continuousVisibleMs: Long,
        pageVisible: Boolean = true,
    ): Int {
        val proof = parseProof(decision.viewabilityUrl)
        return postEventsBatch(
            listOf(
                JSONObject().apply {
                    put("request_id", proof.rid)
                    put("event_type", "viewability")
                    put("exp", proof.exp)
                    put("sig", proof.sig)
                    put("visible_ratio_bps", visibleRatioBps)
                    put("continuous_visible_ms", continuousVisibleMs)
                    put("page_visible", pageVisible)
                    put("occluded", false)
                },
            ),
        )
    }

    fun releaseOnNoRender(decision: Decision, reason: String = "no_render"): Int {
        val proof = parseProof(decision.impressionUrl)
        val payload = JSONObject().apply {
            put("request_id", proof.rid)
            put("exp", proof.exp)
            put("sig", proof.sig)
            put("reason", reason)
        }
        val conn = URL("$base/v1/reservations/release").openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        conn.disconnect()
        return code
    }

    fun resolveSafeLanding(decision: Decision): String? {
        val target = decision.deepLinkUrl ?: decision.landingUrl
        val low = target.trim().lowercase()
        if (low.startsWith("javascript:") || low.startsWith("data:") || low.startsWith("vbscript:") || low.startsWith("//")) {
            return decision.landingUrl.takeIf { it.startsWith("https://") || it.startsWith("http://") }
        }
        return target.takeIf { it.isNotBlank() }
    }

    fun requestAttestationChallenge(publisherId: String, appId: String, platform: String = "android"): String {
        val payload = JSONObject().apply {
            put("platform", platform)
            put("publisher_id", publisherId)
            put("app_id", appId)
        }
        val conn = URL("$base/v1/attestation/challenge").openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
        val text = conn.inputStream.bufferedReader().readText()
        conn.disconnect()
        return JSONObject(text).optString("nonce_id", "")
    }

    fun verifyPlayIntegrity(
        publisherId: String,
        appId: String,
        nonceId: String,
        token: String,
        deviceVerdicts: List<String> = listOf("MEETS_DEVICE_INTEGRITY"),
    ): Int {
        val payload = JSONObject().apply {
            put("platform", "android")
            put("publisher_id", publisherId)
            put("app_id", appId)
            put("nonce_id", nonceId)
            put("token", token)
            put("device_verdicts", JSONArray(deviceVerdicts))
        }
        val conn = URL("$base/v1/attestation/verify").openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        conn.disconnect()
        return code
    }

    fun sendGameHeartbeat(decision: Decision, playIntegrityVerified: Boolean = true, packageMatch: Boolean = true): Int {
        val proof = parseProof(decision.viewabilityUrl)
        return postEventsBatch(
            listOf(
                JSONObject().apply {
                    put("request_id", proof.rid)
                    put("event_type", "viewability")
                    put("exp", proof.exp)
                    put("sig", proof.sig)
                    put("publisher_type", "in_game")
                    put("visible_ratio_bps", 10000)
                    put("continuous_visible_ms", 1000)
                    put("page_visible", true)
                    put(
                        "type_signals",
                        JSONObject().apply {
                            put(
                                "play_integrity",
                                JSONObject().apply {
                                    put("verified", playIntegrityVerified)
                                    put("app_recognition", "PLAY_RECOGNIZED")
                                    put("device_verdicts", JSONArray(listOf("MEETS_DEVICE_INTEGRITY")))
                                    put("package_match", packageMatch)
                                },
                            )
                        },
                    )
                },
            ),
        )
    }

    fun absolute(path: String): String =
        if (path.startsWith("http://") || path.startsWith("https://")) path else base + path
}
