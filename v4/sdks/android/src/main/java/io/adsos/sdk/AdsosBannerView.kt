package io.adsos.sdk

import android.content.Context
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.util.AttributeSet
import android.view.View
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * AdsOS 4.0 Android lifecycle-aware banner container.
 * Gates impression emission strictly on WebView load completion (calling releaseOnNoRender on
 * load failure or early destroy), measures real Rect intersection against window bounds,
 * and pauses continuous viewability measurement when backgrounded.
 */
class AdsosBannerView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : FrameLayout(context, attrs) {
    private var client: AdsosClient? = null
    private var activeDecision: AdsosClient.Decision? = null
    private var foreground = true
    private var rendered = false
    private var renderFailed = false
    private var anchored = false
    private var continuousVisibleMs = 0L
    private var lastTickAtMs = 0L
    private val mainHandler = Handler(Looper.getMainLooper())
    private var webView: WebView? = null
    private val ioExecutor = java.util.concurrent.Executors.newSingleThreadExecutor()

    private val viewabilityPoller = object : Runnable {
        override fun run() {
            val d = activeDecision ?: return
            val c = client ?: return
            if (!rendered || renderFailed) return

            val ratioBps = computeVisibleRatioBps()
            val minBps = if (d.width * d.height >= 242_500) 3000 else 5000
            val visibleNow = foreground && isShown && hasWindowFocus() && ratioBps >= minBps
            val nowMs = System.currentTimeMillis()
            if (visibleNow) {
                if (!anchored) {
                    anchored = true
                    lastTickAtMs = nowMs
                    ioExecutor.execute {
                        runCatching { c.trackViewability(d, ratioBps, 0L, true) }
                    }
                } else {
                    continuousVisibleMs += max(0L, nowMs - lastTickAtMs)
                    lastTickAtMs = nowMs
                    if (continuousVisibleMs >= 1050L) {
                        val elapsed = continuousVisibleMs
                        ioExecutor.execute {
                            runCatching { c.trackViewability(d, ratioBps, elapsed, true) }
                        }
                        return
                    }
                }
            } else {
                continuousVisibleMs = 0L
                lastTickAtMs = nowMs
            }
            mainHandler.postDelayed(this, 100L)
        }
    }

    fun configure(endpoint: String) {
        client = AdsosClient(endpoint)
    }

    fun load(input: AdsosClient.AdInput, onNoFill: (() -> Unit)? = null, onError: ((Throwable) -> Unit)? = null) {
        val c = client ?: return
        rendered = false
        renderFailed = false
        anchored = false
        continuousVisibleMs = 0L
        mainHandler.removeCallbacks(viewabilityPoller)

        ioExecutor.execute {
            runCatching { c.requestAd(input) }.onSuccess { res ->
                mainHandler.post {
                    when (res) {
                        is AdsosClient.AdResult.NoFill -> {
                            activeDecision = null
                            onNoFill?.invoke()
                        }
                        is AdsosClient.AdResult.Filled -> {
                            activeDecision = res.decision
                            renderIntoWebView(res.decision)
                        }
                    }
                }
            }.onFailure { err ->
                mainHandler.post { onError?.invoke(err) }
            }
        }
    }

    private fun renderIntoWebView(decision: AdsosClient.Decision) {
        removeAllViews()
        val wv = WebView(context).apply {
            settings.javaScriptEnabled = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    if (renderFailed || rendered || activeDecision != decision) return
                    rendered = true
                    ioExecutor.execute {
                        runCatching { client?.trackImpression(decision, rendered = true) }
                    }
                    mainHandler.post(viewabilityPoller)
                }

                override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                    if (request == null || request.isForMainFrame) {
                        failRender(decision, "asset_load_error")
                    }
                }
            }
        }
        webView = wv
        addView(wv, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        val safeDoc = "<!DOCTYPE html><html><head><meta charset=\"utf-8\">" +
            "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'\">" +
            "<style>html,body{margin:0;padding:0;overflow:hidden}</style></head><body>" +
            (decision.html ?: "") + "</body></html>"
        wv.loadDataWithBaseURL(null, safeDoc, "text/html", "utf-8", null)
    }

    private fun failRender(decision: AdsosClient.Decision, reason: String) {
        if (renderFailed || rendered) return
        renderFailed = true
        mainHandler.removeCallbacks(viewabilityPoller)
        ioExecutor.execute {
            runCatching { client?.releaseOnNoRender(decision, reason) }
        }
    }

    fun computeVisibleRatioBps(): Int {
        if (width <= 0 || height <= 0 || !isAttachedToWindow || visibility != View.VISIBLE) {
            return 0
        }
        val visibleRect = Rect()
        if (!getGlobalVisibleRect(visibleRect)) {
            return 0
        }
        val totalArea = width.toDouble() * height.toDouble()
        val visibleArea = max(0, visibleRect.width()).toDouble() * max(0, visibleRect.height()).toDouble()
        if (totalArea <= 0.0) return 0
        return ((visibleArea / totalArea) * 10000.0).roundToInt().coerceIn(0, 10000)
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        if (visibility != View.VISIBLE) {
            onBackground()
        } else {
            onForeground()
        }
    }

    fun onForeground() {
        foreground = true
        lastTickAtMs = System.currentTimeMillis()
        if (rendered && !renderFailed && activeDecision != null) {
            mainHandler.removeCallbacks(viewabilityPoller)
            mainHandler.post(viewabilityPoller)
        }
    }

    fun onBackground() {
        foreground = false
        continuousVisibleMs = 0L
        mainHandler.removeCallbacks(viewabilityPoller)
    }

    fun onDestroy() {
        mainHandler.removeCallbacks(viewabilityPoller)
        val d = activeDecision
        val c = client
        if (d != null && c != null && !rendered) {
            ioExecutor.execute {
                runCatching { c.releaseOnNoRender(d, "view_destroyed") }
            }
        }
        webView?.destroy()
        webView = null
        activeDecision = null
    }

    fun isForeground(): Boolean = foreground
}
