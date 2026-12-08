using System;
using System.Globalization;
using System.Text;

namespace Adsos.Sdk.Core
{
    /// <summary>
    /// AdsOS 4.0 Unity pure engine-free SDK core.
    /// Targets 4.0 endpoints: /v1/ad/request, /v1/events/batch, /v1/vast, /v1/vast/event,
    /// /v1/reservations/release with server-signed tracker proofs (rid, exp, sig),
    /// strict consent propagation, and guarded deep-link fallback.
    /// </summary>
    public static class AdsosCore
    {
        public const string PathAdRequest = "/v1/ad/request";
        public const string PathEventsBatch = "/v1/events/batch";
        public const string PathVast = "/v1/vast";
        public const string PathVmap = "/v1/vmap";
        public const string PathVastEvent = "/v1/vast/event";
        public const string PathReservationRelease = "/v1/reservations/release";
        public const string PathAttestationChallenge = "/v1/attestation/challenge";
        public const string PathAttestationVerify = "/v1/attestation/verify";

        public static string BuildConsentJson(ConsentData c)
        {
            var sb = new StringBuilder("{");
            sb.Append("\"region\":\"").Append(JsonEscape(c?.region ?? "NONE")).Append("\"");
            if (!string.IsNullOrEmpty(c?.tcf)) sb.Append(",\"tcf\":\"").Append(JsonEscape(c.tcf)).Append("\"");
            if (!string.IsNullOrEmpty(c?.gpp)) sb.Append(",\"gpp\":\"").Append(JsonEscape(c.gpp)).Append("\"");
            if (!string.IsNullOrEmpty(c?.gppSid)) sb.Append(",\"gppSid\":\"").Append(JsonEscape(c.gppSid)).Append("\"");
            if (!string.IsNullOrEmpty(c?.ccpa)) sb.Append(",\"ccpa\":\"").Append(JsonEscape(c.ccpa)).Append("\"");
            if (c != null && c.gpc) sb.Append(",\"gpc\":true");
            if (c?.purposeConsents != null && c.purposeConsents.Length > 0)
            {
                const string purposeConsentsKey = "purposeConsents";
                sb.Append(",\"").Append(purposeConsentsKey).Append("\":[");
                for (int i = 0; i < c.purposeConsents.Length; i++)
                {
                    if (i > 0) sb.Append(",");
                    sb.Append("\"").Append(JsonEscape(c.purposeConsents[i])).Append("\"");
                }
                sb.Append("]");
            }
            if (!string.IsNullOrEmpty(c?.consentModeV2Json)) sb.Append(",\"consentModeV2\":").Append(c.consentModeV2Json);
            if (c?.piplConsent != null) sb.Append(",\"piplConsent\":").Append(c.piplConsent.Value ? "true" : "false");
            if (c?.piplCrossBorderConsent != null) sb.Append(",\"piplCrossBorderConsent\":").Append(c.piplCrossBorderConsent.Value ? "true" : "false");
            if (c != null && c.coppaChildDirected) sb.Append(",\"coppaChildDirected\":true");
            if (c != null && c.visitorAge > 0) sb.Append(",\"visitorAge\":").Append(c.visitorAge.ToString(CultureInfo.InvariantCulture));
            sb.Append(",\"withdrawn\":").Append((c != null && c.withdrawn) ? "true" : "false");
            sb.Append(",\"denied\":").Append((c != null && c.denied) ? "true" : "false");
            sb.Append("}");
            return sb.ToString();
        }

        public static string BuildRequestBody(
            string requestId, string siteId, string zoneId, string publisherId,
            string deviceType, string language, int? screenWidth, int? screenHeight,
            string geoCountry, ConsentData consent, string[] keywords, string userKey,
            string brandId = "br_default", string attestationKind = null, string attestationToken = null)
        {
            var sb = new StringBuilder("{");
            sb.Append("\"requestId\":\"").Append(JsonEscape(requestId)).Append("\",");
            sb.Append("\"brand_id\":\"").Append(JsonEscape(string.IsNullOrEmpty(brandId) ? "br_default" : brandId)).Append("\",");
            sb.Append("\"siteId\":\"").Append(JsonEscape(siteId)).Append("\",");
            sb.Append("\"zoneId\":\"").Append(JsonEscape(zoneId)).Append("\",");
            if (!string.IsNullOrEmpty(publisherId))
                sb.Append("\"publisherId\":\"").Append(JsonEscape(publisherId)).Append("\",");
            if (!string.IsNullOrEmpty(userKey))
                sb.Append("\"userKey\":\"").Append(JsonEscape(userKey)).Append("\",");
            sb.Append("\"device\":{\"type\":\"").Append(JsonEscape(deviceType ?? "mobile")).Append("\",\"os\":\"unity\"");
            if (!string.IsNullOrEmpty(language))
                sb.Append(",\"language\":\"").Append(JsonEscape(language)).Append("\"");
            if (screenWidth.HasValue)
                sb.Append(",\"width\":").Append(screenWidth.Value.ToString(CultureInfo.InvariantCulture));
            if (screenHeight.HasValue)
                sb.Append(",\"height\":").Append(screenHeight.Value.ToString(CultureInfo.InvariantCulture));
            if (!string.IsNullOrEmpty(attestationKind) && !string.IsNullOrEmpty(attestationToken))
                sb.Append(",\"attestation\":{\"kind\":\"").Append(JsonEscape(attestationKind)).Append("\",\"token\":\"").Append(JsonEscape(attestationToken)).Append("\"}");
            sb.Append("},");
            sb.Append("\"geo\":{\"country\":\"").Append(JsonEscape(geoCountry ?? "")).Append("\"},");
            sb.Append("\"consent\":").Append(BuildConsentJson(consent));
            if (keywords != null && keywords.Length > 0)
            {
                sb.Append(",\"keywords\":[");
                for (int i = 0; i < keywords.Length; i++)
                {
                    if (i > 0) sb.Append(",");
                    sb.Append("\"").Append(JsonEscape(keywords[i])).Append("\"");
                }
                sb.Append("]");
            }
            sb.Append("}");
            return sb.ToString();
        }

        public static string MapPlatformToAttestationKind(string platform)
        {
            if (string.IsNullOrWhiteSpace(platform)) return "";
            switch (platform.Trim().ToLowerInvariant())
            {
                case "android":
                case "play_integrity":
                case "google_play_integrity":
                    return "play_integrity";
                case "ios":
                case "app_attest":
                case "apple_app_attest":
                    return "app_attest";
                case "wechat":
                case "wechat_session":
                case "wechat_code2session":
                    return "wechat_session";
                case "alipay":
                case "alipay_auth":
                case "alipay_auth_token":
                    return "alipay_auth";
                case "douyin":
                case "douyin_session":
                case "douyin_tt_session":
                    return "douyin_session";
                default:
                    return platform.Trim().ToLowerInvariant();
            }
        }

        public static string LocalizedComplianceLabel(string locale, string key)
        {
            var norm = string.IsNullOrWhiteSpace(locale) ? "en" : locale.Trim().ToLowerInvariant();
            if (norm.StartsWith("zh-tw") || norm.StartsWith("zh-hk")) return key == "why" ? "為什麼看到此廣告" : "廣告";
            if (norm.StartsWith("zh")) return key == "why" ? "为什么看到此广告" : "广告";
            if (norm.StartsWith("ja")) return key == "why" ? "この広告について" : "広告";
            if (norm.StartsWith("ko")) return key == "why" ? "이 광고 정보" : "광고";
            if (norm.StartsWith("es")) return key == "why" ? "Por qué este anuncio" : "Publicidad";
            if (norm.StartsWith("pt")) return key == "why" ? "Por que este anúncio" : "Publicidade";
            if (norm.StartsWith("ru")) return key == "why" ? "Почему эта реклама" : "Реклама";
            if (norm.StartsWith("de")) return key == "why" ? "Warum diese Anzeige" : "Anzeige";
            if (norm.StartsWith("fr")) return key == "why" ? "Pourquoi cette publicité" : "Publicité";
            return key == "why" ? "Why this ad" : "Sponsored";
        }

        public static string NewRequestId(string prefix = "unity")
        {
            var ms = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            var rnd = Guid.NewGuid().ToString("N").Substring(0, 8);
            return (string.IsNullOrEmpty(prefix) ? "unity" : prefix) + "_" + ms.ToString(CultureInfo.InvariantCulture) + "_" + rnd;
        }

        public static TrackerProof ParseProof(string trackerUrl)
        {
            var proof = new TrackerProof();
            if (string.IsNullOrWhiteSpace(trackerUrl)) return proof;
            int qIdx = trackerUrl.IndexOf('?');
            if (qIdx < 0 || qIdx + 1 >= trackerUrl.Length) return proof;
            var query = trackerUrl.Substring(qIdx + 1);
            int hashIdx = query.IndexOf('#');
            if (hashIdx >= 0) query = query.Substring(0, hashIdx);
            foreach (var part in query.Split('&'))
            {
                int eq = part.IndexOf('=');
                if (eq <= 0) continue;
                var k = Uri.UnescapeDataString(part.Substring(0, eq));
                var v = Uri.UnescapeDataString(part.Substring(eq + 1));
                if (k == "rid") proof.rid = v;
                else if (k == "exp") proof.exp = v;
                else if (k == "sig") proof.sig = v;
            }
            return proof;
        }

        public static string BuildImpressionBatchBody(TrackerProof proof, bool rendered = true)
        {
            var sb = new StringBuilder("{\"events\":[{");
            sb.Append("\"request_id\":\"").Append(JsonEscape(proof?.rid ?? "")).Append("\",");
            sb.Append("\"event_type\":\"impression\",");
            sb.Append("\"exp\":\"").Append(JsonEscape(proof?.exp ?? "")).Append("\",");
            sb.Append("\"sig\":\"").Append(JsonEscape(proof?.sig ?? "")).Append("\",");
            sb.Append("\"rendered\":").Append(rendered ? "true" : "false");
            sb.Append("}]}");
            return sb.ToString();
        }

        public static string BuildViewabilityBatchBody(TrackerProof proof, int visibleRatioBps, long continuousVisibleMs, bool pageVisible = true)
        {
            var sb = new StringBuilder("{\"events\":[{");
            sb.Append("\"request_id\":\"").Append(JsonEscape(proof?.rid ?? "")).Append("\",");
            sb.Append("\"event_type\":\"viewability\",");
            sb.Append("\"exp\":\"").Append(JsonEscape(proof?.exp ?? "")).Append("\",");
            sb.Append("\"sig\":\"").Append(JsonEscape(proof?.sig ?? "")).Append("\",");
            sb.Append("\"visible_ratio_bps\":").Append(visibleRatioBps.ToString(CultureInfo.InvariantCulture)).Append(",");
            sb.Append("\"continuous_visible_ms\":").Append(continuousVisibleMs.ToString(CultureInfo.InvariantCulture)).Append(",");
            sb.Append("\"page_visible\":").Append(pageVisible ? "true" : "false").Append(",");
            sb.Append("\"occluded\":false");
            sb.Append("}]}");
            return sb.ToString();
        }

        public static string BuildReleaseBody(TrackerProof proof, string reason = "no_render")
        {
            var sb = new StringBuilder("{");
            sb.Append("\"request_id\":\"").Append(JsonEscape(proof?.rid ?? "")).Append("\",");
            sb.Append("\"exp\":\"").Append(JsonEscape(proof?.exp ?? "")).Append("\",");
            sb.Append("\"sig\":\"").Append(JsonEscape(proof?.sig ?? "")).Append("\",");
            sb.Append("\"reason\":\"").Append(JsonEscape(string.IsNullOrEmpty(reason) ? "no_render" : reason)).Append("\"");
            sb.Append("}");
            return sb.ToString();
        }

        public static string BuildVastUrl(string endpoint, string siteId, string zoneId, string placement = "rewarded")
        {
            return endpoint.TrimEnd('/') + PathVast +
                   "?site=" + Uri.EscapeDataString(siteId ?? "") +
                   "&zone=" + Uri.EscapeDataString(zoneId ?? "") +
                   "&placement=" + Uri.EscapeDataString(placement ?? "rewarded");
        }

        public static string BuildVmapUrl(string endpoint, string siteId, string zoneId)
        {
            return endpoint.TrimEnd('/') + PathVmap +
                   "?site=" + Uri.EscapeDataString(siteId ?? "") +
                   "&zone=" + Uri.EscapeDataString(zoneId ?? "");
        }

        public static int ComputeRectVisibilityBps(float minX, float minY, float maxX, float maxY, float screenWidth, float screenHeight)
        {
            float w = maxX - minX;
            float h = maxY - minY;
            if (w <= 0f || h <= 0f || screenWidth <= 0f || screenHeight <= 0f) return 0;
            float ix0 = Math.Max(0f, minX);
            float iy0 = Math.Max(0f, minY);
            float ix1 = Math.Min(screenWidth, maxX);
            float iy1 = Math.Min(screenHeight, maxY);
            if (ix1 <= ix0 || iy1 <= iy0) return 0;
            float visibleArea = (ix1 - ix0) * (iy1 - iy0);
            float totalArea = w * h;
            int bps = (int)Math.Round((visibleArea / totalArea) * 10000.0);
            return Math.Max(0, Math.Min(10000, bps));
        }

        public static string ResolveSafeLanding(string deepLinkUrl, string landingUrl)
        {
            var candidate = !string.IsNullOrWhiteSpace(deepLinkUrl) ? deepLinkUrl.Trim() : (landingUrl ?? "").Trim();
            var low = candidate.ToLowerInvariant();
            if (low.StartsWith("javascript:") || low.StartsWith("data:") || low.StartsWith("vbscript:") || low.StartsWith("//"))
            {
                if (!string.IsNullOrWhiteSpace(landingUrl) &&
                    (landingUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
                     landingUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase)))
                    return landingUrl.Trim();
                return null;
            }
            return string.IsNullOrWhiteSpace(candidate) ? null : candidate;
        }

        public static string BuildAttestationChallengeBody(string platform, string publisherId, string appId, string keyId = "")
        {
            var sb = new StringBuilder("{");
            sb.Append("\"platform\":\"").Append(JsonEscape(platform ?? "unity")).Append("\",");
            sb.Append("\"publisher_id\":\"").Append(JsonEscape(publisherId)).Append("\",");
            sb.Append("\"app_id\":\"").Append(JsonEscape(appId)).Append("\"");
            if (!string.IsNullOrEmpty(keyId))
                sb.Append(",\"key_id\":\"").Append(JsonEscape(keyId)).Append("\"");
            sb.Append("}");
            return sb.ToString();
        }

        public static string BuildAttestationVerifyBody(string platform, string publisherId, string appId, string nonceId, string token, long counter = 1, string keyId = "")
        {
            var sb = new StringBuilder("{");
            sb.Append("\"platform\":\"").Append(JsonEscape(platform ?? "unity")).Append("\",");
            sb.Append("\"publisher_id\":\"").Append(JsonEscape(publisherId)).Append("\",");
            sb.Append("\"app_id\":\"").Append(JsonEscape(appId)).Append("\",");
            sb.Append("\"nonce_id\":\"").Append(JsonEscape(nonceId)).Append("\",");
            sb.Append("\"token\":\"").Append(JsonEscape(token)).Append("\",");
            sb.Append("\"counter\":").Append(counter.ToString(CultureInfo.InvariantCulture));
            if (!string.IsNullOrEmpty(keyId))
                sb.Append(",\"key_id\":\"").Append(JsonEscape(keyId)).Append("\"");
            sb.Append("}");
            return sb.ToString();
        }

        public static string JsonEscape(string s)
        {
            if (s == null) return "";
            var sb = new StringBuilder(s.Length + 8);
            foreach (var ch in s)
            {
                switch (ch)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (ch < ' ') sb.Append("\\u").Append(((int)ch).ToString("x4"));
                        else sb.Append(ch);
                        break;
                }
            }
            return sb.ToString();
        }
    }

    public sealed class ConsentData
    {
        public string region;
        public string tcf;
        public string gpp;
        public string gppSid;
        public string ccpa;
        public bool gpc;
        public string consentModeV2Json;
        public bool? piplConsent;
        public bool? piplCrossBorderConsent;
        public bool coppaChildDirected;
        public int visitorAge;
        public string[] purposeConsents;
        public bool withdrawn;
        public bool denied;
    }

    [Serializable]
    public sealed class ComplianceDecision
    {
        public string[] matched_packs;
        public string[] matched_pack_versions;
        public string[] party_countries;
        public string privacy_mode;
        public bool ad_label_required;
        public string ad_label_text;
        public bool one_click_close_required;
        public bool why_this_ad_required;
        public string why_this_ad_url;
        public bool ai_generated;
        public string ai_disclosure_text;
        public string algorithm_filing_id;
        public bool do_not_sell_link;
        public string data_residency_region;
        public bool cross_border_consent_required;
    }

    public sealed class TrackerProof
    {
        public string rid = "";
        public string exp = "";
        public string sig = "";
    }
}
