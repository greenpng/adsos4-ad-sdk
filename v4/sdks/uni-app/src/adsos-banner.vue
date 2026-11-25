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
    />
    <view v-else class="adsos-banner-fallback">
      <text class="adsos-banner-title">{{ decision.title || 'Sponsored' }}</text>
    </view>
  </view>
</template>

<script>
// AdsOS 4.0 uni-app banner component targeting /v1/ad/request, /v1/events/batch, /v1/reservations/release.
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
      visibleAt: 0,
      viewTimer: null,
    };
  },
  mounted() {
    this.loadAd();
  },
  beforeUnmount() {
    this.cleanup();
  },
  beforeDestroy() {
    this.cleanup();
  },
  methods: {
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
      try {
        const res = await adsos.requestAd(cfg, {
          siteId: this.siteId,
          zoneId: this.zoneId,
          publisherId: this.publisherId,
          device: { type: 'mobile', width: this.width, height: this.height },
          consent: this.consent,
        });
        if (!res.filled || !res.decision) {
          this.decision = null;
          this.$emit('no-fill');
          return;
        }
        this.decision = res.decision;
        this.rendered = true;
        this.visibleAt = Date.now();
        this.$emit('filled', res.decision);
        void adsos.trackImpression(cfg, res.decision, true);
        void adsos.trackViewability(cfg, res.decision, 10000, 0, true);
        this.viewTimer = setTimeout(() => {
          if (this.decision) {
            void adsos.trackViewability(cfg, this.decision, 10000, 1050, true);
          }
        }, 1050);
      } catch (err) {
        this.$emit('error', err);
      }
    },
    handleClick() {
      if (!this.decision) return;
      const cfg = this.buildConfig();
      const elapsed = this.visibleAt > 0 ? Math.max(0, Date.now() - this.visibleAt) : undefined;
      void adsos.trackClick(cfg, this.decision, { visibleRatioBps: 10000, timeToClickMs: elapsed, pageVisible: true });
      const target = adsos.resolveSafeLanding(this.decision);
      if (target) {
        this.$emit('open-landing', target);
      }
    },
    cleanup() {
      if (this.viewTimer) {
        clearTimeout(this.viewTimer);
        this.viewTimer = null;
      }
      if (this.decision && !this.rendered) {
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
