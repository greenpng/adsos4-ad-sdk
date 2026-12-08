'use strict';
const { requestAd, trackEvent, releaseReservation, COMPLIANCE_I18N_LABELS } = require('../../index.js');

Component({
  props: {
    endpoint: '',
    brandId: 'br_default',
    siteId: '',
    zoneId: ''
  },
  data: {
    visible: true,
    decision: null,
    adLabel: COMPLIANCE_I18N_LABELS['zh-CN'].adLabel,
    whyThisAdLabel: COMPLIANCE_I18N_LABELS['zh-CN'].whyThisAd
  },
  didMount() {
    this.loadAd();
  },
  methods: {
    async loadAd() {
      if (!this.props.endpoint || !this.props.zoneId) return;
      const res = await requestAd({ endpoint: this.props.endpoint, brandId: this.props.brandId }, {
        siteId: this.props.siteId,
        zoneId: this.props.zoneId,
        consent: { region: 'PIPL', piplConsent: true, piplCrossBorderConsent: false }
      });
      if (res.filled) {
        const lbl = (res.decision.compliance && res.decision.compliance.ad_label_text) || COMPLIANCE_I18N_LABELS['zh-CN'].adLabel;
        this.setData({ decision: res.decision, adLabel: lbl });
        await trackEvent({ endpoint: this.props.endpoint }, res.decision, 'impression');
      }
    },
    onTap() {
      if (this.data.decision) void trackEvent({ endpoint: this.props.endpoint }, this.data.decision, 'click');
    },
    onWhyThisAd() {
      const url = this.data.decision && this.data.decision.compliance && this.data.decision.compliance.why_this_ad_url;
      if (url && typeof this.props.onWhyThisAd === 'function') this.props.onWhyThisAd(url);
    },
    onClose() {
      if (this.data.decision) void releaseReservation({ endpoint: this.props.endpoint, brandId: this.props.brandId }, this.data.decision, 'user_closed');
      this.setData({ visible: false });
    }
  }
});
