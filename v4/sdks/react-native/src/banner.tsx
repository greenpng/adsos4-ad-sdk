import React, { useEffect, useRef, useState } from 'react';
import { AppState, Image, Linking, Pressable, Text, View } from 'react-native';
import {
  AdRequestInput,
  AdsosRnConfig,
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
 * Requests ads from /v1/ad/request, emits signed impression/viewability/click events via
 * /v1/events/batch, guards landing URLs fail-closed, and releases unrendered holds via
 * /v1/reservations/release when unmounted before render.
 */
export function AdsosBanner(props: AdsosBannerProps) {
  const { config, input, width = 320, height = 50, onFilled, onNoFill, onError, onOpenLanding } = props;
  const [decision, setDecision] = useState<Decision | null>(null);
  const renderedRef = useRef(false);
  const visibleAtRef = useRef<number | null>(null);
  const decisionRef = useRef<Decision | null>(null);
  const activeRef = useRef(true);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      activeRef.current = state === 'active';
    });
    return () => {
      sub.remove();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let viewTimer: ReturnType<typeof setTimeout> | null = null;
    renderedRef.current = false;
    visibleAtRef.current = null;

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
        renderedRef.current = true;
        visibleAtRef.current = Date.now();
        setDecision(res.decision);
        onFilled?.(res.decision);
        void trackImpression(config, res.decision, true);
        void trackViewability(config, res.decision, 10000, 0, activeRef.current);
        viewTimer = setTimeout(() => {
          if (!cancelled && activeRef.current && decisionRef.current) {
            void trackViewability(config, decisionRef.current, 10000, 1050, true);
          }
        }, 1050);
      })
      .catch((err) => {
        if (!cancelled) onError?.(err);
      });

    return () => {
      cancelled = true;
      if (viewTimer) clearTimeout(viewTimer);
      if (decisionRef.current && !renderedRef.current) {
        void releaseOnNoRender(config, decisionRef.current, 'banner_unmounted');
      }
    };
  }, [config, input.siteId, input.zoneId]);

  const handlePress = () => {
    const current = decisionRef.current;
    if (!current) return;
    const elapsed = visibleAtRef.current ? Math.max(0, Date.now() - visibleAtRef.current) : undefined;
    void trackClick(config, current, { visibleRatioBps: 10000, timeToClickMs: elapsed, pageVisible: activeRef.current });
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

  return (
    <Pressable onPress={handlePress} style={{ width, height, overflow: 'hidden' }} accessibilityRole="link">
      {decision.kind === 'image' && (decision as unknown as { imageUrl?: string }).imageUrl ? (
        <Image
          source={{ uri: (decision as unknown as { imageUrl?: string }).imageUrl }}
          style={{ width, height }}
          resizeMode="contain"
        />
      ) : (
        <View style={{ width, height, justifyContent: 'center', alignItems: 'center' }}>
          <Text numberOfLines={2}>{(decision as unknown as { title?: string }).title || 'Sponsored'}</Text>
        </View>
      )}
    </Pressable>
  );
}
