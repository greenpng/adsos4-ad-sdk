package io.adsos.sdk

import android.content.Context
import android.util.AttributeSet
import android.widget.FrameLayout

/**
 * AdsOS 4.0 Android lifecycle-aware banner container.
 * Pauses continuous viewability measurement when backgrounded and releases
 * unrendered budget reservations on destroy.
 */
class AdsosBannerView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : FrameLayout(context, attrs) {
    private var client: AdsosClient? = null
    private var activeDecision: AdsosClient.Decision? = null
    private var foreground = true
    private var rendered = false

    fun configure(endpoint: String) {
        client = AdsosClient(endpoint)
    }

    fun onForeground() {
        foreground = true
    }

    fun onBackground() {
        foreground = false
    }

    fun onDestroy() {
        val d = activeDecision
        val c = client
        if (d != null && c != null && !rendered) {
            c.releaseOnNoRender(d, "view_destroyed")
        }
        activeDecision = null
    }

    fun isForeground(): Boolean = foreground
}
