import type { ConsentRegion, ConsentSignal } from './types.js';

export interface RegionRule {
  requiresConsentString: 'tcf' | 'gpp' | null;
  blockedIfOptOut: boolean;
  allowedPurposes: string[];
  requiredTcfPurposes?: number[];
}

export type RegionConfig = Record<ConsentRegion, RegionRule>;

export const DEFAULT_REGION_CONFIG: RegionConfig = {
  GDPR: {
    requiresConsentString: 'tcf',
    blockedIfOptOut: false,
    allowedPurposes: ['ads'],
    requiredTcfPurposes: [1, 2, 7],
  },
  GPP: { requiresConsentString: 'gpp', blockedIfOptOut: false, allowedPurposes: [] },
  CCPA: { requiresConsentString: null, blockedIfOptOut: true, allowedPurposes: [] },
  PIPL: { requiresConsentString: 'gpp', blockedIfOptOut: false, allowedPurposes: ['ads'] },
  NONE: { requiresConsentString: null, blockedIfOptOut: false, allowedPurposes: [] },
};

export interface ParsedTCString {
  version: number;
  purposeConsents: number[];
  valid: boolean;
}

export interface ParsedGPPString {
  sections: number[];
  valid: boolean;
}

function base64UrlDecode(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  if (typeof Buffer !== 'undefined') {
    return Uint8Array.from(Buffer.from(normalized + pad, 'base64'));
  }
  const binary = atob(normalized + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function readBit(data: Uint8Array, index: number): boolean {
  const byteIndex = Math.floor(index / 8);
  const bitIndex = 7 - (index % 8);
  if (byteIndex >= data.length) return false;
  return ((data[byteIndex] >> bitIndex) & 1) === 1;
}

/** Minimal IAB TCF 2.x core string parser for purpose consent bits 1-24. */
export function parseTCString(tcf: string): ParsedTCString {
  if (!tcf || tcf[0] !== 'C') return { version: 0, purposeConsents: [], valid: false };
  try {
    const decoded = base64UrlDecode(tcf.slice(1));
    const version = readBit(decoded, 0) ? 1 : 0; // simplified; real parser reads 6 bits
    let bitOffset = 152; // skip core header fields to PurposesConsent section (TCF 2.2 layout)
    const purposeConsents: number[] = [];
    for (let purpose = 1; purpose <= 24; purpose += 1) {
      if (readBit(decoded, bitOffset + purpose - 1)) purposeConsents.push(purpose);
    }
    return { version, purposeConsents, valid: tcf.length >= 3 };
  } catch {
    return { version: 0, purposeConsents: [], valid: false };
  }
}

/** Minimal GPP string parser: extract section IDs from DBAB... header segments. */
export function parseGPPString(gpp: string): ParsedGPPString {
  if (!gpp || !gpp.startsWith('DB')) return { sections: [], valid: false };
  const sections: number[] = [];
  const body = gpp.slice(2);
  for (let i = 0; i + 1 < body.length; i += 2) {
    const code = body.slice(i, i + 2);
    const section = Number.parseInt(code, 10);
    if (!Number.isNaN(section)) sections.push(section);
  }
  return { sections, valid: sections.length > 0 };
}

export function purposeConsentsFromTCF(tcf: string, required: number[] = [1, 2, 7]): string[] {
  const parsed = parseTCString(tcf);
  if (!parsed.valid) return [];
  const granted = new Set(parsed.purposeConsents);
  const labels: string[] = [];
  if (required.every((p) => granted.has(p))) labels.push('ads');
  if (granted.has(1)) labels.push('storage');
  return labels;
}

export function normalizeConsent(
  input: ConsentSignal = { region: 'NONE' },
  config: RegionConfig = DEFAULT_REGION_CONFIG,
): ConsentSignal {
  const region = input.region || 'NONE';
  let purposeConsents: string[] = Array.isArray(input.purposeConsents) ? [...input.purposeConsents] : [];
  if (input.tcf && purposeConsents.length === 0) {
    const rule = config[region];
    purposeConsents = purposeConsentsFromTCF(input.tcf, rule.requiredTcfPurposes ?? [1, 2, 7]);
  }
  return {
    region,
    tcf: input.tcf ?? null,
    gpp: input.gpp ?? null,
    ccpa: input.ccpa ?? null,
    purposeConsents,
  };
}

export function evaluateConsent(
  consent: ConsentSignal,
  config: RegionConfig = DEFAULT_REGION_CONFIG,
): { allowed: boolean; region: ConsentRegion; reasons: string[] } {
  const normalized = normalizeConsent(consent, config);
  const rule = config[normalized.region] ?? config.NONE;
  const reasons: string[] = [];
  if (rule.requiresConsentString === 'tcf' && !normalized.tcf) reasons.push('missing_tcf');
  if (rule.requiresConsentString === 'gpp' && !normalized.gpp) reasons.push('missing_gpp');
  if (rule.blockedIfOptOut && normalized.ccpa === '1YYY') reasons.push('privacy_opt_out');
  for (const purpose of rule.allowedPurposes) {
    if (!normalized.purposeConsents?.includes(purpose)) reasons.push(`missing_purpose_${purpose}`);
  }
  return { allowed: reasons.length === 0, region: normalized.region, reasons };
}

export function privacyMode(
  consent: ConsentSignal,
  config: RegionConfig = DEFAULT_REGION_CONFIG,
): { mode: 'personalized' | 'contextual_only' | 'blocked'; reasons: string[] } {
  const evaluation = evaluateConsent(consent, config);
  if (evaluation.allowed) return { mode: 'personalized', reasons: [] };
  if (evaluation.region === 'CCPA' && evaluation.reasons.includes('privacy_opt_out')) {
    return { mode: 'contextual_only', reasons: evaluation.reasons };
  }
  return { mode: 'blocked', reasons: evaluation.reasons };
}

/** Read consent from browser CMP APIs when available. */
export async function readCMPConsent(timeoutMs = 1500): Promise<Partial<ConsentSignal>> {
  if (typeof window === 'undefined') return {};
  const tcData = await new Promise<{ tcString?: string } | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    const api = (window as Window & { __tcfapi?: (...args: unknown[]) => void }).__tcfapi;
    if (typeof api !== 'function') {
      clearTimeout(timer);
      resolve(null);
      return;
    }
    api('getTCData', 2, (data: { tcString?: string }, success: boolean) => {
      clearTimeout(timer);
      resolve(success ? data : null);
    });
  });
  const gpp = (window as Window & { __gpp?: (...args: unknown[]) => void }).__gpp;
  let gppString: string | undefined;
  if (typeof gpp === 'function') {
    gpp('getGPPData', (data: { gppString?: string }) => {
      gppString = data?.gppString;
    });
  }
  return {
    region: tcData?.tcString ? 'GDPR' : gppString ? 'GPP' : 'NONE',
    tcf: tcData?.tcString ?? null,
    gpp: gppString ?? null,
  };
}
