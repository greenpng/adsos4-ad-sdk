using System;
using System.Collections;
using System.Text;
using Adsos.Sdk.Core;
using UnityEngine;
using UnityEngine.Networking;

namespace Adsos.Sdk
{
    [Serializable]
    public sealed class AdsosTrackers
    {
        public string impression;
        public string viewability;
        public string click;
        public string progress;
    }

    [Serializable]
    public sealed class AdsosDecision
    {
        public string requestId;
        public string auctionId;
        public string campaignId;
        public string creativeId;
        public string billingModel;
        public string format;
        public string kind;
        public string html;
        public string imageUrl;
        public string videoUrl;
        public string landingUrl;
        public string deepLinkUrl;
        public AdsosTrackers trackers;
        public ComplianceDecision compliance;
    }

    [Serializable]
    internal sealed class AdsosDecisionWrapper
    {
        public bool ok;
        public AdsosDecision decision;
    }

    /// <summary>
    /// AdsOS 4.0 Unity runtime client wrapping AdsosCore over UnityWebRequest.
    /// Targets /v1/ad/request, /v1/events/batch, /v1/vast, /v1/vast/event, and /v1/reservations/release.
    /// </summary>
    public sealed class AdsosClient : MonoBehaviour
    {
        public string endpoint = "";
        public string brandId = "br_default";
        public int timeoutSeconds = 8;

        private bool _isForeground = true;

        private void OnApplicationPause(bool pauseStatus)
        {
            _isForeground = !pauseStatus;
        }

        public IEnumerator RequestAd(
            string siteId,
            string zoneId,
            string publisherId,
            ConsentData consent,
            Action<AdsosDecision> onFilled,
            Action onNoFill,
            Action<string> onError,
            string geoCountry = "",
            string[] keywords = null,
            string userKey = "",
            string attestationToken = null,
            string attestationPlatform = "")
        {
            var baseUrl = (endpoint ?? "").TrimEnd('/');
            var requestId = AdsosCore.NewRequestId("unity");
            var attestationKind = AdsosCore.MapPlatformToAttestationKind(attestationPlatform);
            var body = AdsosCore.BuildRequestBody(
                requestId, siteId, zoneId, publisherId,
                "mobile", Application.systemLanguage.ToString(),
                Screen.width, Screen.height, geoCountry, consent, keywords, userKey,
                brandId, attestationKind, attestationToken);

            using (var req = new UnityWebRequest(baseUrl + AdsosCore.PathAdRequest, UnityWebRequest.kHttpVerbPOST))
            {
                req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(body));
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.SetRequestHeader("Cache-Control", "no-store");
                req.SetRequestHeader("X-AdsOS-Brand-ID", string.IsNullOrEmpty(brandId) ? "br_default" : brandId);
                req.timeout = timeoutSeconds > 0 ? timeoutSeconds : 8;

                yield return req.SendWebRequest();

                if (req.responseCode == 204)
                {
                    onNoFill?.Invoke();
                    yield break;
                }
                if (req.result != UnityWebRequest.Result.Success || req.responseCode != 200)
                {
                    onError?.Invoke(string.IsNullOrEmpty(req.error) ? ("HTTP " + req.responseCode) : req.error);
                    yield break;
                }
                var wrapper = JsonUtility.FromJson<AdsosDecisionWrapper>(req.downloadHandler.text);
                if (wrapper == null || wrapper.decision == null || wrapper.decision.trackers == null)
                {
                    onError?.Invoke("malformed_decision");
                    yield break;
                }
                onFilled?.Invoke(wrapper.decision);
            }
        }

        public IEnumerator TrackImpression(AdsosDecision decision, bool rendered = true)
        {
            if (decision?.trackers == null) yield break;
            var proof = AdsosCore.ParseProof(decision.trackers.impression);
            var body = AdsosCore.BuildImpressionBatchBody(proof, rendered);
            yield return PostJson(AdsosCore.PathEventsBatch, body);
        }

        public IEnumerator TrackViewability(AdsosDecision decision, int visibleRatioBps, long continuousVisibleMs)
        {
            if (decision?.trackers == null) yield break;
            var proof = AdsosCore.ParseProof(decision.trackers.viewability);
            var body = AdsosCore.BuildViewabilityBatchBody(proof, visibleRatioBps, continuousVisibleMs, _isForeground);
            yield return PostJson(AdsosCore.PathEventsBatch, body);
        }

        public IEnumerator ReleaseOnNoRender(AdsosDecision decision, string reason = "no_render")
        {
            if (decision?.trackers == null) yield break;
            var proof = AdsosCore.ParseProof(decision.trackers.impression);
            var body = AdsosCore.BuildReleaseBody(proof, reason);
            yield return PostJson(AdsosCore.PathReservationRelease, body);
        }

        public IEnumerator SendGameHeartbeat(AdsosDecision decision, int visibleRatioBps = 10000, long continuousVisibleMs = 1000)
        {
            if (decision?.trackers == null) yield break;
            var proof = AdsosCore.ParseProof(decision.trackers.viewability);
            var body = "{\"events\":[{\"request_id\":\"" + AdsosCore.JsonEscape(proof.rid) +
                       "\",\"event_type\":\"viewability\",\"exp\":\"" + AdsosCore.JsonEscape(proof.exp) +
                       "\",\"sig\":\"" + AdsosCore.JsonEscape(proof.sig) +
                       "\",\"publisher_type\":\"in_game\",\"visible_ratio_bps\":" + visibleRatioBps +
                       ",\"continuous_visible_ms\":" + continuousVisibleMs +
                       ",\"page_visible\":" + (_isForeground ? "true" : "false") + "}]}";
            yield return PostJson(AdsosCore.PathEventsBatch, body);
        }

        public IEnumerator VerifyAttestation(string platform, string publisherId, string appId, string nonceId, string token, long counter = 1, string keyId = "")
        {
            var body = AdsosCore.BuildAttestationVerifyBody(platform, publisherId, appId, nonceId, token, counter, keyId);
            yield return PostJson(AdsosCore.PathAttestationVerify, body);
        }

        public string BuildRewardedVastUrl(string siteId, string zoneId)
        {
            return AdsosCore.BuildVastUrl(endpoint, siteId, zoneId, "rewarded");
        }

        public void OpenSafeLanding(AdsosDecision decision)
        {
            if (decision == null) return;
            var target = AdsosCore.ResolveSafeLanding(decision.deepLinkUrl, decision.landingUrl);
            if (!string.IsNullOrEmpty(target))
            {
                Application.OpenURL(target);
            }
        }

        private IEnumerator PostJson(string path, string jsonBody)
        {
            var baseUrl = (endpoint ?? "").TrimEnd('/');
            using (var req = new UnityWebRequest(baseUrl + path, UnityWebRequest.kHttpVerbPOST))
            {
                req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(jsonBody));
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.timeout = timeoutSeconds > 0 ? timeoutSeconds : 8;
                yield return req.SendWebRequest();
            }
        }
    }
}
