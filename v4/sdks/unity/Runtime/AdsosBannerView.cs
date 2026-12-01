using System;
using System.Collections;
using Adsos.Sdk.Core;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.UI;

namespace Adsos.Sdk
{
    /// <summary>
    /// AdsOS 4.0 Unity lifecycle-aware banner view.
    /// Gates impression beacons strictly on real Texture2D load (releasing unrendered holds on failure),
    /// measures real RectTransform viewport intersection across foreground frames, and pauses on background/focus loss.
    /// </summary>
    public sealed class AdsosBannerView : MonoBehaviour
    {
        public AdsosClient client;
        public RawImage targetImage;

        private AdsosDecision _activeDecision;
        private Texture2D _loadedTexture;
        private bool _rendered;
        private bool _foreground = true;
        private bool _focused = true;
        private Coroutine _loadRoutine;
        private Coroutine _viewRoutine;

        private void OnApplicationPause(bool pauseStatus)
        {
            _foreground = !pauseStatus;
        }

        private void OnApplicationFocus(bool hasFocus)
        {
            _focused = hasFocus;
        }

        public void LoadBanner(string siteId, string zoneId, string publisherId, ConsentData consent)
        {
            if (client == null) return;
            _rendered = false;
            StopActiveRoutines();
            _loadRoutine = StartCoroutine(LoadCoroutine(siteId, zoneId, publisherId, consent));
        }

        private IEnumerator LoadCoroutine(string siteId, string zoneId, string publisherId, ConsentData consent)
        {
            AdsosDecision filled = null;
            string reqErr = null;
            yield return client.RequestAd(
                siteId, zoneId, publisherId, consent,
                d => filled = d,
                () => filled = null,
                err => reqErr = err
            );
            if (filled == null || reqErr != null)
            {
                _activeDecision = null;
                yield break;
            }
            _activeDecision = filled;

            if (!string.IsNullOrEmpty(filled.imageUrl))
            {
                using (var texReq = UnityWebRequestTexture.GetTexture(filled.imageUrl))
                {
                    texReq.timeout = client.timeoutSeconds > 0 ? client.timeoutSeconds : 8;
                    yield return texReq.SendWebRequest();
                    if (texReq.result != UnityWebRequest.Result.Success)
                    {
                        yield return client.ReleaseOnNoRender(filled, "asset_load_error");
                        _activeDecision = null;
                        yield break;
                    }
                    _loadedTexture = DownloadHandlerTexture.GetContent(texReq);
                    if (_loadedTexture == null || _loadedTexture.width <= 0 || _loadedTexture.height <= 0)
                    {
                        yield return client.ReleaseOnNoRender(filled, "asset_empty_texture");
                        _activeDecision = null;
                        yield break;
                    }
                    if (targetImage != null)
                    {
                        targetImage.texture = _loadedTexture;
                    }
                }
            }

            _rendered = true;
            yield return client.TrackImpression(filled, true);
            _viewRoutine = StartCoroutine(ObserveViewabilityCoroutine(filled));
        }

        private IEnumerator ObserveViewabilityCoroutine(AdsosDecision decision)
        {
            bool anchored = false;
            float continuousMs = 0f;
            var wait = new WaitForSeconds(0.1f);
            while (_activeDecision == decision)
            {
                yield return wait;
                int ratioBps = ComputeCurrentViewportRatioBps();
                bool visibleNow = _foreground && _focused && gameObject.activeInHierarchy && ratioBps >= 5000;
                if (!visibleNow)
                {
                    continuousMs = 0f;
                    continue;
                }
                if (!anchored)
                {
                    anchored = true;
                    yield return client.TrackViewability(decision, ratioBps, 0);
                }
                continuousMs += 100f;
                if (continuousMs >= 1050f)
                {
                    yield return client.TrackViewability(decision, ratioBps, (long)continuousMs);
                    yield break;
                }
            }
        }

        private int ComputeCurrentViewportRatioBps()
        {
            var rt = transform as RectTransform;
            if (rt == null) return 0;
            var corners = new Vector3[4];
            rt.GetWorldCorners(corners);
            float minX = corners[0].x, maxX = corners[2].x;
            float minY = corners[0].y, maxY = corners[2].y;
            return AdsosCore.ComputeRectVisibilityBps(minX, minY, maxX, maxY, Screen.width, Screen.height);
        }

        private void StopActiveRoutines()
        {
            if (_loadRoutine != null) { StopCoroutine(_loadRoutine); _loadRoutine = null; }
            if (_viewRoutine != null) { StopCoroutine(_viewRoutine); _viewRoutine = null; }
        }

        private void OnDestroy()
        {
            StopActiveRoutines();
            if (_activeDecision != null && !_rendered && client != null)
            {
                client.StartCoroutine(client.ReleaseOnNoRender(_activeDecision, "view_destroyed"));
            }
            _activeDecision = null;
        }
    }
}
