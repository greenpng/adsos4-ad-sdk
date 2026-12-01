import React, { useEffect, useRef, useState } from 'react';
import { AppState, Dimensions, Image, Linking, Pressable, Text, View } from 'react-native';
import {
  AdRequestInput,
  AdsosRnConfig,
  computeRectVisibilityBps,
  Decision,
  releaseOnNoRender,
  requestAd,
  resolveSafeLanding,
  trackClick,
  trackImpression,
  trackViewability,
} from './index';

export interface AdsosBannerProps {
  config: AdsosRnConfig;
  input: AdRequestInput;
  width?: number;
  height?: number;
  onFilled?: (decision: Decision) => void;
  onNoFill?: () => void;
  onError?: (err: unknown) => void;
  onOpenLanding?: (url: string) => void;
}

/**
 * AdsOS 4.0 React Native lifecycle-aware banner view.
 * Gates impression emission strictly on <Image onLoad> / view layout completion
 * (calling /v1/reservations/release on <Image onError> or unmount before render),
 * measures real measureInWindow viewport intersection across AppState foreground ticks,
 * and validates landing URLs fail-closed.
 */
export function AdsosBanner(props: AdsosBannerProps) {
  const { config, input, width = 320, height = 50, onFilled, onNoFill, onError, onOpenLanding } = props;
  const [decision, setDecision] = useState<Decision | null>(null);
  const viewRef = useRef<View | null>(null);
  const renderedRef = useRef(false);
  const renderFailedRef = useRef(false);
  const anchoredRef = useRef(false);
  const visibleAtRef = useRef<number | null>(null);
  const continuousStartRef = useRef<number | null>(null);
  const lastRatioRef = useRef(0);
  const decisionRef = useRef<Decision | null>(null);
  const activeRef = useRef(true);
  const pollerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPoller = () => {
    if (pollerRef.current) {
      clearInterval(pollerRef.current);
      pollerRef.current = null;
    }
  };

  const sampleViewability = (current: Decision) => {
    if (!renderedRef.current || renderFailedRef.current) return;
    const node = viewRef.current;
    if (!node || typeof node.measureInWindow !== 'function') return;
    node.measureInWindow((x: number, y: number, w: number, h: number) => {
      const win = Dimensions.get('window');
      const ratioBps = computeRectVisibilityBps(x, y, w, h, win.width, win.height);
      lastRatioRef.current = ratioBps;
      const minBps = (current.width || width) * (current.height || height) >= 242500 ? 3000 : 5000;
      if (!activeRef.current || ratioBps < minBps) {
        continuousStartRef.current = null;
        return;
      }
      const now = Date.now();
      if (!anchoredRef.current) {
        anchoredRef.current = true;
        continuousStartRef.current = now;
        void trackViewability(config, current, ratioBps, 0, true);
        return;
      }
      if (continuousStartRef.current === null) {
        continuousStartRef.current = now;
        return;
      }
      const elapsed = now - continuousStartRef.current;
      if (elapsed >= 1050) {
        stopPoller();
        void trackViewability(config, current, ratioBps, elapsed, true);
      }
    });
  };

  const startPoller = (current: Decision) => {
    stopPoller();
    pollerRef.current = setInterval(() => sampleViewability(current), 100);
  };

  const handleAssetRendered = (current: Decision) => {
    if (renderedRef.current || renderFailedRef.current || decisionRef.current !== current) return;
    renderedRef.current = true;
    visibleAtRef.current = Date.now();
    void trackImpression(config, current, true);
    startPoller(current);
  };

  const handleAssetError = (current: Decision, reason = 'asset_load_error') => {
    if (renderFailedRef.current || renderedRef.current || decisionRef.current !== current) return;
    renderFailedRef.current = true;
    stopPoller();
    void releaseOnNoRender(config, current, reason);
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      activeRef.current = state === 'active';
      if (!activeRef.current) {
        continuousStartRef.current = null;
      }
    });
    return () => {
      sub.remove();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    stopPoller();
    renderedRef.current = false;
    renderFailedRef.current = false;
    anchoredRef.current = false;
    visibleAtRef.current = null;
    continuousStartRef.current = null;

    requestAd(config, input)
      .then((res) => {
        if (cancelled) {
          if (res.filled && res.decision) {
            void releaseOnNoRender(config, res.decision, 'banner_unmounted');
          }
          return;
        }
        if (!res.filled || !res.decision) {
          decisionRef.current = null;
          setDecision(null);
          onNoFill?.();
          return;
        }
        decisionRef.current = res.decision;
        setDecision(res.decision);
        onFilled?.(res.decision);
      })
      .catch((err) => {
        if (!cancelled) onError?.(err);
      });

    return () => {
      cancelled = true;
      stopPoller();
      if (decisionRef.current && !renderedRef.current && !renderFailedRef.current) {
        void releaseOnNoRender(config, decisionRef.current, 'banner_unmounted');
      }
    };
  }, [config, input.siteId, input.zoneId]);

  const handlePress = () => {
    const current = decisionRef.current;
    if (!current) return;
    const elapsed = visibleAtRef.current ? Math.max(0, Date.now() - visibleAtRef.current) : undefined;
    void trackClick(config, current, {
      visibleRatioBps: lastRatioRef.current,
      timeToClickMs: elapsed,
      pageVisible: activeRef.current,
    });
    const target = resolveSafeLanding(current);
    if (!target) return;
    if (onOpenLanding) {
      onOpenLanding(target);
    } else {
      void Linking.openURL(target);
    }
  };

  if (!decision) {
    return <View style={{ width, height }} />;
  }

  const hasImage = Boolean(decision.imageUrl);
  return (
    <View ref={viewRef} collapsable={false}>
      <Pressable onPress={handlePress} style={{ width, height, overflow: 'hidden' }} accessibilityRole="link">
        {hasImage ? (
          <Image
            source={{ uri: decision.imageUrl }}
            style={{ width, height }}
            resizeMode="contain"
            onLoad={() => handleAssetRendered(decision)}
            onError={() => handleAssetError(decision, 'asset_load_error')}
          />
        ) : (
          <View
            style={{ width, height, justifyContent: 'center', alignItems: 'center' }}
            onLayout={() => handleAssetRendered(decision)}
          >
            <Text numberOfLines={2}>{decision.title || 'Sponsored'}</Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}
