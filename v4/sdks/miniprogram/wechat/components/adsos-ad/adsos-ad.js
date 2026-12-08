'use strict';
const { requestAd, trackEvent, releaseReservation, COMPLIANCE_I18N_LABELS } = require('../../index.js');

Component({
  properties: {
    endpoint: { type: String, value: '' },
    brandId: { type: String, value: 'br_default' },
    siteId: { type: String, value: '' },
    zoneId: { type: String, value: '' }
  },
  data: {
    visible: true,
    decision: null,
    adLabel: COMPLIANCE_I18N_LABELS['zh-CN'].adLabel,
    whyThisAdLabel: COMPLIANCE_I18N_LABELS['zh-CN'].whyThisAd
  },
  lifetimes: {
    attached() {
      this.loadAd();
    }
  },
  methods: {
    async loadAd() {
      if (!this.data.endpoint || !this.data.zoneId) return;
      const res = await requestAd({ endpoint: this.data.endpoint, brandId: this.data.brandId }, {
        siteId: this.data.siteId,
        zoneId: this.data.zoneId,
        consent: { region: 'PIPL', piplConsent: true, piplCrossBorderConsent: false }
      });
      if (res.filled) {
        const lbl = (res.decision.compliance && res.decision.compliance.ad_label_text) || COMPLIANCE_I18N_LABELS['zh-CN'].adLabel;
        this.setData({ decision: res.decision, adLabel: lbl });
        await trackEvent({ endpoint: this.data.endpoint }, res.decision, 'impression');
      }
    },
    onTap() {
      if (this.data.decision) void trackEvent({ endpoint: this.data.endpoint }, this.data.decision, 'click');
    },
    onWhyThisAd() {
      const url = this.data.decision && this.data.decision.compliance && this.data.decision.compliance.why_this_ad_url;
      if (url) this.triggerEvent('whythisad', { url });
    },
    onClose() {
      if (this.data.decision) void releaseReservation({ endpoint: this.data.endpoint, brandId: this.data.brandId }, this.data.decision, 'user_closed');
      this.setData({ visible: false });
    }
  }
});
