/* AdsOS 4.0 Built-in CMP — MIT License
 * WCAG 2.2 AA accessible, 10-language auto-localized Consent Management Platform
 * Supporting IAB TCF v2.2 (__tcfapi), IAB GPP v1 (__gpp), Google Consent Mode v2,
 * CCPA/CPRA + Global Privacy Control (GPC), and CN PIPL + separate Cross-Border consent.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'adsos4_cmp_v1';
  var SUPPORTED_LOCALES = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'pt', 'ru', 'de', 'fr'];

  var I18N = {
    'zh-CN': {
      title: '隐私与广告同意设置',
      desc: '我们和合作伙伴使用上下文及经您同意的数据来展示相关广告并防止欺诈。拒绝非必要项仍可获得上下文广告。',
      acceptAll: '全部同意',
      rejectAll: '全部拒绝',
      save: '保存设置',
      manage: '管理偏好',
      close: '关闭广告隐私设置',
      essentialLabel: '必要安全与上下文广告',
      personalizeLabel: '个性化广告与效果衡量 (TCF / Consent Mode v2)',
      piplLabel: '中国《个人信息保护法》(PIPL) 同意',
      piplCrossBorderLabel: '中国 PIPL 跨境传输单独同意（未勾选则仅提供上下文广告）',
      doNotSellLabel: '请勿出售或共享我的个人信息 (CCPA / GPC)'
    },
    'zh-TW': {
      title: '隱私與廣告同意設定',
      desc: '我們與合作夥伴會使用上下文及經您同意的訊號提供相關廣告與防詐保護。拒絕非必要項目仍可顯示上下文廣告。',
      acceptAll: '全部同意',
      rejectAll: '全部拒絕',
      save: '儲存設定',
      manage: '管理偏好',
      close: '關閉隱私設定',
      essentialLabel: '必要安全與上下文廣告',
      personalizeLabel: '個人化廣告與成效評估 (TCF / Consent Mode v2)',
      piplLabel: 'PIPL 個人資訊處理同意',
      piplCrossBorderLabel: 'PIPL 跨境傳輸單獨同意',
      doNotSellLabel: '請勿出售或分享我的個人資訊 (CCPA / GPC)'
    },
    'en': {
      title: 'Privacy & Ad Consent Preferences',
      desc: 'We and our partners use contextual signals and, with your permission, consent signals to deliver relevant ads and prevent fraud. Rejecting non-essential consent still serves safe contextual ads.',
      acceptAll: 'Accept All',
      rejectAll: 'Reject All',
      save: 'Save Preferences',
      manage: 'Privacy Choices',
      close: 'Close privacy preferences dialog',
      essentialLabel: 'Essential Security & Contextual Ads',
      personalizeLabel: 'Personalized Ads & Measurement (TCF v2.2 / Consent Mode v2)',
      piplLabel: 'PIPL Personal Information Processing Consent',
      piplCrossBorderLabel: 'PIPL Separate Cross-Border Transfer Consent (contextual-only when unchecked)',
      doNotSellLabel: 'Do Not Sell or Share My Personal Information (CCPA / GPC)'
    },
    'ja': {
      title: 'プライバシーと広告の同意設定',
      desc: '当社およびパートナーはコンテキスト情報とお客様の同意に基づき広告配信と不正防止を行います。拒否した場合でも安全なコンテキスト広告のみ表示されます。',
      acceptAll: 'すべて許可',
      rejectAll: 'すべて拒否',
      save: '設定を保存',
      manage: '設定を管理',
      close: '設定ダイアログを閉じる',
      essentialLabel: '必須セキュリティ・コンテキスト広告',
      personalizeLabel: 'パーソナライズ広告と測定 (TCF / Consent Mode v2)',
      piplLabel: '個人情報処理の同意',
      piplCrossBorderLabel: '越境データ移転の個別同意',
      doNotSellLabel: '個人情報の販売・共有を拒否 (CCPA / GPC)'
    },
    'ko': {
      title: '개인정보 및 광고 동의 설정',
      desc: '당사와 파트너는 문맥 신호 및 사용자 동의를 바탕으로 관련 광고를 제공하고 부정 행위를 방지합니다. 거부 시 문맥 광고만 제공됩니다.',
      acceptAll: '모두 동의',
      rejectAll: '모두 거부',
      save: '설정 저장',
      manage: '설정 관리',
      close: '개인정보 설정 닫기',
      essentialLabel: '필수 보안 및 문맥 광고',
      personalizeLabel: '맞춤형 광고 및 성과 측정 (TCF / Consent Mode v2)',
      piplLabel: '개인정보 처리 동의',
      piplCrossBorderLabel: '국외 이전 별도 동의',
      doNotSellLabel: '개인정보 판매 또는 공유 거부 (CCPA / GPC)'
    },
    'es': {
      title: 'Preferencias de Privacidad y Anuncios',
      desc: 'Usamos señales contextuales y, con su permiso, datos de consentimiento para mostrar anuncios relevantes y prevenir fraudes.',
      acceptAll: 'Aceptar todo',
      rejectAll: 'Rechazar todo',
      save: 'Guardar preferencias',
      manage: 'Gestionar opciones',
      close: 'Cerrar preferencias de privacidad',
      essentialLabel: 'Seguridad esencial y anuncios contextuales',
      personalizeLabel: 'Anuncios personalizados y medición (TCF / Consent Mode v2)',
      piplLabel: 'Consentimiento de tratamiento de datos (PIPL)',
      piplCrossBorderLabel: 'Consentimiento separado de transferencia transfronteriza',
      doNotSellLabel: 'No vender ni compartir mi información personal (CCPA / GPC)'
    },
    'pt': {
      title: 'Preferências de Privacidade e Anúncios',
      desc: 'Utilizamos sinais contextuais e, com a sua permissão, consentimento para exibir anúncios relevantes e prevenir fraudes.',
      acceptAll: 'Aceitar tudo',
      rejectAll: 'Rejeitar tudo',
      save: 'Salvar preferências',
      manage: 'Gerenciar opções',
      close: 'Fechar preferências de privacidade',
      essentialLabel: 'Segurança essencial e anúncios contextuais',
      personalizeLabel: 'Anúncios personalizados e medição (TCF / Consent Mode v2)',
      piplLabel: 'Consentimento de tratamento de dados (PIPL / LGPD)',
      piplCrossBorderLabel: 'Consentimento separado de transferência internacional',
      doNotSellLabel: 'Não vender nem compartilhar minhas informações pessoais (CCPA / GPC)'
    },
    'ru': {
      title: 'Настройки конфиденциальности и рекламы',
      desc: 'Мы используем контекстные сигналы и ваше согласие для показа релевантной рекламы и защиты от мошенничества.',
      acceptAll: 'Принять все',
      rejectAll: 'Отклонить все',
      save: 'Сохранить настройки',
      manage: 'Управление настройками',
      close: 'Закрыть настройки конфиденциальности',
      essentialLabel: 'Базовая безопасность и контекстная реклама',
      personalizeLabel: 'Персонализированная реклама и аналитика (TCF / Consent Mode v2)',
      piplLabel: 'Согласие на обработку персональных данных',
      piplCrossBorderLabel: 'Отдельное согласие на трансграничную передачу данных',
      doNotSellLabel: 'Не продавать и не передавать мои данные (CCPA / GPC)'
    },
    'de': {
      title: 'Datenschutz- und Anzeigeneinstellungen',
      desc: 'Wir verwenden kontextbezogene Signale und mit Ihrer Einwilligung Datenschutzsignale für relevante Werbung und Betrugsprävention.',
      acceptAll: 'Alle akzeptieren',
      rejectAll: 'Alle ablehnen',
      save: 'Einstellungen speichern',
      manage: 'Einstellungen verwalten',
      close: 'Datenschutzeinstellungen schließen',
      essentialLabel: 'Notwendige Sicherheit & kontextbezogene Werbung',
      personalizeLabel: 'Personalisierte Werbung & Messung (TCF v2.2 / Consent Mode v2)',
      piplLabel: 'Einwilligung zur Datenverarbeitung (PIPL)',
      piplCrossBorderLabel: 'Gesonderte Einwilligung zur grenzüberschreitenden Übertragung',
      doNotSellLabel: 'Meine Daten nicht verkaufen oder weitergeben (CCPA / GPC)'
    },
    'fr': {
      title: 'Préférences de confidentialité et publicités',
      desc: 'Nous utilisons des signaux contextuels et, avec votre accord, vos choix de confidentialité pour afficher des annonces pertinentes et prévenir la fraude.',
      acceptAll: 'Tout accepter',
      rejectAll: 'Tout refuser',
      save: 'Enregistrer mes choix',
      manage: 'Gérer mes choix',
      close: 'Fermer les préférences de confidentialité',
      essentialLabel: 'Sécurité essentielle et publicités contextuelles',
      personalizeLabel: 'Publicités personnalisées et mesure (TCF v2.2 / Consent Mode v2)',
      piplLabel: 'Consentement au traitement des données',
      piplCrossBorderLabel: 'Consentement distinct pour le transfert transfrontalier',
      doNotSellLabel: 'Ne pas vendre ni partager mes informations (CCPA / GPC)'
    }
  };

  function detectLocale(preferred) {
    var raw = preferred && preferred !== 'auto'
      ? preferred
      : (typeof navigator !== 'undefined' && navigator.language) ||
        (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang) ||
        'en';
    var low = String(raw || 'en').trim().toLowerCase().replace(/_/g, '-');
    if (low.indexOf('zh-tw') === 0 || low.indexOf('zh-hk') === 0 || low.indexOf('zh-hant') === 0) return 'zh-TW';
    if (low.indexOf('zh') === 0) return 'zh-CN';
    var short = low.split('-')[0];
    for (var i = 0; i < SUPPORTED_LOCALES.length; i++) {
      if (SUPPORTED_LOCALES[i].toLowerCase() === short) return SUPPORTED_LOCALES[i];
    }
    return 'en';
  }

  function hasGPC() {
    return typeof navigator !== 'undefined' && navigator.globalPrivacyControl === true;
  }

  function defaultState(opts) {
    var gpc = hasGPC();
    return {
      version: 1,
      decided: false,
      region: (opts && opts.region) || 'NONE',
      personalized: !gpc && Boolean(opts && opts.defaultGranted),
      piplConsent: !gpc && Boolean(opts && opts.defaultGranted),
      piplCrossBorderConsent: false,
      doNotSell: gpc,
      gpc: gpc,
      tcf: '',
      gpp: '',
      gppSid: '',
      updatedAt: 0
    };
  }

  function loadStoredState(opts) {
    var base = defaultState(opts);
    try {
      if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            base = Object.assign(base, parsed);
          }
        }
      }
    } catch (_) {}
    if (hasGPC()) {
      base.gpc = true;
      base.doNotSell = true;
      base.personalized = false;
      base.piplCrossBorderConsent = false;
    }
    return base;
  }

  function saveStoredState(state) {
    state.updatedAt = Date.now();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch (_) {}
  }

  var state = loadStoredState({});
  var listenersTCF = [];
  var listenersGPP = [];
  var listenerIdSeq = 1;
  var currentLocale = 'en';
  var dialogHost = null;
  var lastFocused = null;

  function buildConsentSignal(st) {
    var s = st || state;
    var gpc = Boolean(s.gpc || hasGPC());
    var allowPers = !gpc && Boolean(s.personalized) && !s.doNotSell;
    var modeV2 = {
      ad_storage: allowPers ? 'granted' : 'denied',
      ad_user_data: allowPers ? 'granted' : 'denied',
      ad_personalization: allowPers ? 'granted' : 'denied',
      analytics_storage: allowPers ? 'granted' : 'denied'
    };
    return {
      region: s.region || 'NONE',
      tcf: s.tcf || undefined,
      gpp: s.gpp || undefined,
      gppSid: s.gppSid || undefined,
      ccpa: s.doNotSell ? '1YYN' : '1YNN',
      gpc: gpc,
      consentModeV2: modeV2,
      piplConsent: Boolean(s.piplConsent),
      piplCrossBorderConsent: Boolean(s.piplCrossBorderConsent)
    };
  }

  function syncDataLayer(sig) {
    if (typeof root !== 'undefined') {
      root.dataLayer = root.dataLayer || [];
      root.dataLayer.push({
        event: 'adsos_consent_update',
        adsos_consent: sig.consentModeV2
      });
    }
  }

  function buildTCData() {
    var gpc = Boolean(state.gpc || hasGPC());
    var pers = !gpc && Boolean(state.personalized) && !state.doNotSell;
    return {
      tcString: state.tcf || '',
      cmpId: 404,
      cmpVersion: 4,
      gdprApplies: state.region === 'GDPR',
      tcfPolicyVersion: 4,
      cmpStatus: 'loaded',
      eventStatus: state.decided ? 'useractioncomplete' : 'cmpuishown',
      purpose: {
        consents: { 1: pers, 2: true, 3: pers, 4: pers, 7: pers },
        legitimateInterests: { 2: true, 7: true }
      }
    };
  }

  function buildGPPData() {
    return {
      gppVersion: '1.1',
      cmpStatus: 'loaded',
      cmpDisplayStatus: state.decided ? 'hidden' : 'visible',
      signalStatus: state.decided ? 'ready' : 'not ready',
      supportedAPIs: ['2:tcfeuv2', '6:uspv1', '7:usnat'],
      gppString: state.gpp || '',
      applicableSections: state.gppSid ? String(state.gppSid).split(',').map(Number) : [0]
    };
  }

  function notifyListeners() {
    var tc = buildTCData();
    var gpp = buildGPPData();
    var sig = buildConsentSignal(state);
    syncDataLayer(sig);
    listenersTCF.forEach(function (entry) {
      try { entry.cb(tc, true); } catch (_) {}
    });
    listenersGPP.forEach(function (entry) {
      try { entry.cb({ eventName: 'signalStatus', data: gpp.signalStatus, pingData: gpp }, true); } catch (_) {}
    });
    if (typeof document !== 'undefined' && typeof document.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      document.dispatchEvent(new CustomEvent('adsos:consent', { detail: sig }));
    }
  }

  function installAPIs() {
    if (typeof root === 'undefined') return;
    if (typeof root.__tcfapi !== 'function') {
      root.__tcfapi = function (cmd, ver, cb) {
        if (typeof cb !== 'function') return;
        if (cmd === 'ping') {
          cb({ gdprApplies: state.region === 'GDPR', cmpLoaded: true, cmpStatus: 'loaded', tcfPolicyVersion: 4, cmpId: 404, cmpVersion: 4 }, true);
        } else if (cmd === 'getTCData') {
          cb(buildTCData(), true);
        } else if (cmd === 'addEventListener') {
          var id = listenerIdSeq++;
          listenersTCF.push({ id: id, cb: cb });
          var d = buildTCData();
          d.listenerId = id;
          cb(d, true);
        } else if (cmd === 'removeEventListener') {
          listenersTCF = listenersTCF.filter(function (x) { return x.id !== ver; });
          cb(true);
        }
      };
    }
    if (typeof root.__gpp !== 'function') {
      root.__gpp = function (cmd, cb, param) {
        if (typeof cb !== 'function') return;
        if (cmd === 'ping') {
          cb(buildGPPData(), true);
        } else if (cmd === 'getGPPData') {
          cb(buildGPPData(), true);
        } else if (cmd === 'addEventListener') {
          var id = listenerIdSeq++;
          listenersGPP.push({ id: id, cb: cb });
          cb({ eventName: 'sectionChange', listenerId: id, data: buildGPPData(), pingData: buildGPPData() }, true);
        } else if (cmd === 'removeEventListener') {
          listenersGPP = listenersGPP.filter(function (x) { return x.id !== param; });
          cb(true, true);
        }
      };
    }
  }

  function closeModal() {
    if (dialogHost && dialogHost.parentNode) {
      dialogHost.parentNode.removeChild(dialogHost);
    }
    dialogHost = null;
    if (lastFocused && typeof lastFocused.focus === 'function') {
      try { lastFocused.focus(); } catch (_) {}
    }
    lastFocused = null;
  }

  function acceptAll() {
    state.decided = true;
    state.personalized = !hasGPC();
    state.piplConsent = !hasGPC();
    state.piplCrossBorderConsent = !hasGPC();
    state.doNotSell = hasGPC();
    saveStoredState(state);
    notifyListeners();
    closeModal();
    return buildConsentSignal(state);
  }

  function rejectAll() {
    state.decided = true;
    state.personalized = false;
    state.piplConsent = false;
    state.piplCrossBorderConsent = false;
    state.doNotSell = true;
    saveStoredState(state);
    notifyListeners();
    closeModal();
    return buildConsentSignal(state);
  }

  function savePreferences(prefs) {
    if (prefs && typeof prefs === 'object') {
      if (prefs.personalized !== undefined) state.personalized = Boolean(prefs.personalized) && !hasGPC();
      if (prefs.piplConsent !== undefined) state.piplConsent = Boolean(prefs.piplConsent) && !hasGPC();
      if (prefs.piplCrossBorderConsent !== undefined) state.piplCrossBorderConsent = Boolean(prefs.piplCrossBorderConsent) && !hasGPC();
      if (prefs.doNotSell !== undefined) state.doNotSell = Boolean(prefs.doNotSell) || hasGPC();
      if (prefs.region) state.region = String(prefs.region);
    }
    state.decided = true;
    saveStoredState(state);
    notifyListeners();
    closeModal();
    return buildConsentSignal(state);
  }

  function open(opts) {
    if (typeof document === 'undefined' || !document.body) return;
    closeModal();
    currentLocale = detectLocale((opts && opts.locale) || currentLocale);
    var t = I18N[currentLocale] || I18N.en;
    lastFocused = document.activeElement;

    var host = document.createElement('div');
    host.id = 'adsos4-cmp-dialog-host';
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-modal', 'true');
    host.setAttribute('aria-labelledby', 'adsos4-cmp-title');
    host.setAttribute('aria-describedby', 'adsos4-cmp-desc');
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(15,23,42,0.68);display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

    var styleEl = document.createElement('style');
    styleEl.textContent = '#adsos4-cmp-card :focus-visible{outline:3px solid #1d4ed8;outline-offset:2px;} .adsos4-cmp-btn{min-width:112px;min-height:44px;padding:10px 16px;font-size:14px;font-weight:600;border-radius:8px;cursor:pointer;border:2px solid #0f172a;}';

    var card = document.createElement('div');
    card.id = 'adsos4-cmp-card';
    card.style.cssText = 'background:#ffffff;color:#0f172a;max-width:520px;width:100%;border-radius:12px;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,0.35);line-height:1.5;';

    var h2 = document.createElement('h2');
    h2.id = 'adsos4-cmp-title';
    h2.style.cssText = 'margin:0 0 8px 0;font-size:18px;font-weight:700;color:#0f172a;';
    h2.textContent = t.title;

    var p = document.createElement('p');
    p.id = 'adsos4-cmp-desc';
    p.style.cssText = 'margin:0 0 14px 0;font-size:14px;color:#1e293b;';
    p.textContent = t.desc;

    var form = document.createElement('div');
    form.style.cssText = 'display:flex;flex-direction:column;gap:10px;margin-bottom:16px;';

    function mkToggle(id, label, checked, disabled) {
      var wrap = document.createElement('label');
      wrap.htmlFor = id;
      wrap.style.cssText = 'display:flex;align-items:center;gap:10px;font-size:13px;color:#0f172a;min-height:28px;';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.id = id;
      cb.checked = Boolean(checked);
      cb.disabled = Boolean(disabled);
      cb.style.cssText = 'width:20px;height:20px;accent-color:#1d4ed8;';
      var span = document.createElement('span');
      span.textContent = label;
      wrap.appendChild(cb);
      wrap.appendChild(span);
      return { wrap: wrap, cb: cb };
    }

    var tEss = mkToggle('adsos4-cmp-ess', t.essentialLabel, true, true);
    var tPers = mkToggle('adsos4-cmp-pers', t.personalizeLabel, state.personalized, false);
    var tPipl = mkToggle('adsos4-cmp-pipl', t.piplLabel, state.piplConsent, false);
    var tCb = mkToggle('adsos4-cmp-pipl-cb', t.piplCrossBorderLabel, state.piplCrossBorderConsent, false);
    var tDns = mkToggle('adsos4-cmp-dns', t.doNotSellLabel, state.doNotSell, false);

    form.appendChild(tEss.wrap);
    form.appendChild(tPers.wrap);
    form.appendChild(tPipl.wrap);
    form.appendChild(tCb.wrap);
    form.appendChild(tDns.wrap);

    var btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;';

    var btnReject = document.createElement('button');
    btnReject.type = 'button';
    btnReject.className = 'adsos4-cmp-btn';
    btnReject.style.cssText += 'background:#ffffff;color:#0f172a;';
    btnReject.textContent = t.rejectAll;
    btnReject.onclick = rejectAll;

    var btnSave = document.createElement('button');
    btnSave.type = 'button';
    btnSave.className = 'adsos4-cmp-btn';
    btnSave.style.cssText += 'background:#e2e8f0;color:#0f172a;border-color:#475569;';
    btnSave.textContent = t.save;
    btnSave.onclick = function () {
      savePreferences({
        personalized: tPers.cb.checked,
        piplConsent: tPipl.cb.checked,
        piplCrossBorderConsent: tCb.cb.checked,
        doNotSell: tDns.cb.checked
      });
    };

    var btnAccept = document.createElement('button');
    btnAccept.type = 'button';
    btnAccept.className = 'adsos4-cmp-btn';
    btnAccept.style.cssText += 'background:#1d4ed8;color:#ffffff;border-color:#1e40af;';
    btnAccept.textContent = t.acceptAll;
    btnAccept.onclick = acceptAll;

    btnRow.appendChild(btnReject);
    btnRow.appendChild(btnSave);
    btnRow.appendChild(btnAccept);

    card.appendChild(styleEl);
    card.appendChild(h2);
    card.appendChild(p);
    card.appendChild(form);
    card.appendChild(btnRow);
    host.appendChild(card);

    host.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeModal();
      } else if (ev.key === 'Tab') {
        var focusable = card.querySelectorAll('button:not([disabled]), input:not([disabled])');
        if (!focusable.length) return;
        var first = focusable[0];
        var last = focusable[focusable.length - 1];
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }
    });

    document.body.appendChild(host);
    dialogHost = host;
    btnReject.focus();
  }

  function init(opts) {
    var o = opts || {};
    currentLocale = detectLocale(o.locale);
    state = loadStoredState(o);
    if (o.region) state.region = String(o.region);
    installAPIs();
    notifyListeners();
    if (!state.decided && o.autoOpen !== false && typeof document !== 'undefined' && document.body) {
      open({ locale: currentLocale });
    }
    return buildConsentSignal(state);
  }

  var api = {
    version: '4.10.0',
    supportedLocales: SUPPORTED_LOCALES.slice(),
    detectLocale: detectLocale,
    init: init,
    open: open,
    close: closeModal,
    acceptAll: acceptAll,
    rejectAll: rejectAll,
    savePreferences: savePreferences,
    getConsent: function () { return buildConsentSignal(state); },
    getLabel: function (locale) { return I18N[detectLocale(locale)] || I18N.en; }
  };

  if (typeof root !== 'undefined') {
    root.AdsosCMP = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
