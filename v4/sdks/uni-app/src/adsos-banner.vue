<template>
  <view
    v-if="decision"
    class="adsos-banner"
    :style="{ width: width + 'px', height: height + 'px' }"
    @tap="handleClick"
  >
    <image
      v-if="decision.imageUrl"
      :src="decision.imageUrl"
      mode="aspectFit"
      class="adsos-banner-img"
      :style="{ width: width + 'px', height: height + 'px' }"
      @load="onImageLoad"
      @error="onImageError"
    />
    <view v-else class="adsos-banner-fallback">
      <text class="adsos-banner-title">{{ decision.title || 'Sponsored' }}</text>
    </view>
  </view>
</template>

<script>
// AdsOS 4.0 uni-app banner component targeting /v1/ad/request, /v1/events/batch, /v1/reservations/release.
// Gates impression emission strictly on @load (releasing holds on @error), uses uni.createIntersectionObserver
// for real viewport visibility ratios, and tracks uni.onAppShow/onAppHide foreground state.
const adsos = require('./adsos.js');

export default {
  name: 'AdsosBanner',
  props: {
    endpoint: { type: String, required: true },
    siteId: { type: String, required: true },
    zoneId: { type: String, required: true },
    publisherId: { type: String, default: '' },
    consent: { type: Object, default: () => ({ region: 'NONE' }) },
    width: { type: Number, default: 320 },
    height: { type: Number, default: 50 },
  },
  data() {
    return {
      decision: null,
      rendered: false,
      renderFailed: false,
      foreground: true,
      anchored: false,
      visibleRatioBps: 0,
      visibleAt: 0,
      continuousStart: 0,
      viewTimer: null,
      intersectionObserver: null,
    };
  },
  mounted() {
    if (typeof uni !== 'undefined') {
      if (typeof uni.onAppShow === 'function') {
        uni.onAppShow(this.onAppShowHandler);
      }
      if (typeof uni.onAppHide === 'function') {
        uni.onAppHide(this.onAppHideHandler);
      }
    }
    this.loadAd();
  },
  beforeUnmount() {
    this.cleanup();
  },
  beforeDestroy() {
    this.cleanup();
  },
  methods: {
    onAppShowHandler() {
      this.foreground = true;
    },
    onAppHideHandler() {
      this.foreground = false;
      this.continuousStart = 0;
    },
    buildConfig() {
      return {
        endpoint: this.endpoint,
        request(opts) {
          return new Promise((resolve, reject) => {
            uni.request({
              url: opts.url,
              method: opts.method || 'POST',
              header: { 'Content-Type': 'application/json' },
              data: opts.body,
              success(res) {
                resolve({ status: res.statusCode, body: res.data });
              },
              fail: reject,
            });
          });
        },
      };
    },
    async loadAd() {
      const cfg = this.buildConfig();
      this.rendered = false;
      this.renderFailed = false;
      this.anchored = false;
      this.continuousStart = 0;
      try {
        const res = await adsos.requestAd(cfg, {
          siteId: this.siteId,
          zoneId: this.zoneId,
          publisherId: this.publisherId,
          device: { type: 'mobile', os: 'uni-app', width: this.width, height: this.height },
          consent: this.consent,
        });
        if (!res.filled || !res.decision) {
          this.decision = null;
          this.$emit('no-fill');
          return;
        }
        this.decision = res.decision;
        this.$emit('filled', res.decision);
        if (!res.decision.imageUrl) {
          this.$nextTick(() => {
            this.onImageLoad();
          });
        }
      } catch (err) {
        this.$emit('error', err);
      }
    },
    onImageLoad() {
      if (!this.decision || this.rendered || this.renderFailed) return;
      this.rendered = true;
      this.visibleAt = Date.now();
      const cfg = this.buildConfig();
      void adsos.trackImpression(cfg, this.decision, true);
      this.startIntersectionObserver(cfg, this.decision);
    },
    onImageError() {
      if (!this.decision || this.renderFailed || this.rendered) return;
      this.renderFailed = true;
      void adsos.releaseOnNoRender(this.buildConfig(), this.decision, 'asset_load_error');
      this.$emit('error', new Error('asset_load_error'));
    },
    startIntersectionObserver(cfg, decision) {
      if (this.intersectionObserver) {
        this.intersectionObserver.disconnect();
        this.intersectionObserver = null;
      }
      if (typeof uni !== 'undefined' && typeof uni.createIntersectionObserver === 'function') {
        const observer = uni.createIntersectionObserver(this, { thresholds: [0, 0.3, 0.5, 1] });
        observer.relativeToViewport().observe('.adsos-banner', (res) => {
          this.visibleRatioBps = Math.max(0, Math.min(10000, Math.round((res.intersectionRatio || 0) * 10000)));
        });
        this.intersectionObserver = observer;
      }
      if (this.viewTimer) clearInterval(this.viewTimer);
      this.viewTimer = setInterval(() => {
        if (!this.decision || this.decision !== decision || this.renderFailed) {
          clearInterval(this.viewTimer);
          this.viewTimer = null;
          return;
        }
        const minBps = this.width * this.height >= 242500 ? 3000 : 5000;
        if (!this.foreground || this.visibleRatioBps < minBps) {
          this.continuousStart = 0;
          return;
        }
        const now = Date.now();
        if (!this.anchored) {
          this.anchored = true;
          this.continuousStart = now;
          void adsos.trackViewability(cfg, decision, this.visibleRatioBps, 0, true);
          return;
        }
        if (!this.continuousStart) {
          this.continuousStart = now;
          return;
        }
        const elapsed = now - this.continuousStart;
        if (elapsed >= 1050) {
          clearInterval(this.viewTimer);
          this.viewTimer = null;
          void adsos.trackViewability(cfg, decision, this.visibleRatioBps, elapsed, true);
        }
      }, 100);
    },
    handleClick() {
      if (!this.decision) return;
      const cfg = this.buildConfig();
      const elapsed = this.visibleAt > 0 ? Math.max(0, Date.now() - this.visibleAt) : undefined;
      void adsos.trackClick(cfg, this.decision, {
        visibleRatioBps: this.visibleRatioBps,
        timeToClickMs: elapsed,
        pageVisible: this.foreground,
      });
      const target = adsos.resolveSafeLanding(this.decision);
      if (target) {
        this.$emit('open-landing', target);
      }
    },
    cleanup() {
      if (this.viewTimer) {
        clearInterval(this.viewTimer);
        this.viewTimer = null;
      }
      if (this.intersectionObserver) {
        this.intersectionObserver.disconnect();
        this.intersectionObserver = null;
      }
      if (typeof uni !== 'undefined') {
        if (typeof uni.offAppShow === 'function') uni.offAppShow(this.onAppShowHandler);
        if (typeof uni.offAppHide === 'function') uni.offAppHide(this.onAppHideHandler);
      }
      if (this.decision && !this.rendered && !this.renderFailed) {
        void adsos.releaseOnNoRender(this.buildConfig(), this.decision, 'component_destroyed');
      }
    },
  },
};
</script>

<style scoped>
.adsos-banner {
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.adsos-banner-img {
  display: block;
}
.adsos-banner-title {
  font-size: 14px;
}
</style>
