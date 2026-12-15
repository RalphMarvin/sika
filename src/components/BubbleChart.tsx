import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Circle, G, Text as SvgText } from 'react-native-svg';

import type { DomainCategorySlice } from '../services';
import { colors, fontFamily, radii, spacing } from '../theme';
import { BUBBLE_PALETTE, CATEGORY_META } from './categoryMeta';

interface BubbleChartProps {
  slices: readonly DomainCategorySlice[];
  width?: number;
  height?: number;
}

interface PlacedBubble {
  slice: DomainCategorySlice;
  x: number;
  y: number;
  r: number;
  color: string;
}

function packBubbles(
  slices: readonly DomainCategorySlice[],
  width: number,
  height: number,
): PlacedBubble[] {
  if (slices.length === 0) return [];

  const maxAmount = Math.max(...slices.map((s) => s.amount), 1);
  const minR = 36;
  const maxR = 68;
  const gap = 8;

  const raw: { slice: DomainCategorySlice; r: number; x: number; y: number; color: string }[] = [];

  for (let i = 0; i < slices.length; i++) {
    const slice = slices[i];
    const ratio = Math.sqrt(slice.amount / maxAmount);
    const r = minR + ratio * (maxR - minR);
    const color = BUBBLE_PALETTE[i % BUBBLE_PALETTE.length];

    if (i === 0) {
      raw.push({ slice, r, x: 0, y: 0, color });
      continue;
    }

    let bestX = 0;
    let bestY = 0;
    let bestDistSq = Number.POSITIVE_INFINITY;

    // Deterministic candidate search around every placed bubble
    for (let j = 0; j < raw.length; j++) {
      const anchor = raw[j];
      const dist = anchor.r + r + gap;
      for (let step = 0; step < 36; step++) {
        const angle = (step * 10 * Math.PI) / 180;
        const cx = anchor.x + Math.cos(angle) * dist;
        const cy = anchor.y + Math.sin(angle) * dist;

        let overlaps = false;
        for (let k = 0; k < raw.length; k++) {
          const other = raw[k];
          const dx = cx - other.x;
          const dy = cy - other.y;
          const minDist = other.r + r + gap - 0.5;
          if (dx * dx + dy * dy < minDist * minDist) {
            overlaps = true;
            break;
          }
        }

        if (!overlaps) {
          // Slight horizontal bias so the cluster looks wide & balanced
          const score = cx * cx * 0.72 + cy * cy * 1.25;
          if (score < bestDistSq) {
            bestDistSq = score;
            bestX = cx;
            bestY = cy;
          }
        }
      }
    }

    raw.push({ slice, r, x: bestX, y: bestY, color });
  }

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const b of raw) {
    minX = Math.min(minX, b.x - b.r);
    maxX = Math.max(maxX, b.x + b.r);
    minY = Math.min(minY, b.y - b.r);
    maxY = Math.max(maxY, b.y + b.r);
  }

  const padding = 10;
  const clusterW = Math.max(maxX - minX, 1);
  const clusterH = Math.max(maxY - minY, 1);
  const scale = Math.min(
    (width - padding * 2) / clusterW,
    (height - padding * 2) / clusterH,
    1,
  );

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return raw.map((b) => ({
    slice: b.slice,
    x: width / 2 + (b.x - centerX) * scale,
    y: height / 2 + (b.y - centerY) * scale,
    r: b.r * scale,
    color: b.color,
  }));
}

export function BubbleChart({
  slices,
  width = 340,
  height = 250,
}: BubbleChartProps) {
  const scale = useSharedValue(0.86);
  const opacity = useSharedValue(0);

  const bubbles = useMemo(
    () => packBubbles(slices, width, height),
    [slices, width, height],
  );

  useEffect(() => {
    scale.value = 0.86;
    opacity.value = 0;
    scale.value = withSpring(1, { damping: 14, stiffness: 140 });
    opacity.value = withSpring(1, { damping: 18, stiffness: 120 });
  }, [slices, scale, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  if (slices.length === 0) {
    return (
      <View style={[styles.emptyBox, { height }]}>
        <Text style={styles.emptyTitle}>No purchases yet</Text>
        <Text style={styles.emptySub}>
          Tick items off in Budget Items to see your spending breakdown.
        </Text>
      </View>
    );
  }

  return (
    <Animated.View style={[styles.wrap, animatedStyle]}>
      <Svg width={width} height={height} accessibilityLabel="Category spending bubble chart">
        {bubbles.map((b) => {
          const pctFontSize = Math.max(13, Math.min(24, b.r * 0.36));
          const labelFontSize = Math.max(10, Math.min(13, b.r * 0.21));
          return (
            <G key={b.slice.category}>
              <Circle cx={b.x} cy={b.y} r={b.r} fill={b.color} />
              <SvgText
                x={b.x}
                y={b.y - labelFontSize * 0.25}
                fill={colors.ink}
                fontSize={pctFontSize}
                fontFamily={fontFamily.bold}
                textAnchor="middle"
                alignmentBaseline="central"
              >
                {`${b.slice.percentage}%`}
              </SvgText>
              <SvgText
                x={b.x}
                y={b.y + pctFontSize * 0.72}
                fill={colors.ink}
                fontSize={labelFontSize}
                fontFamily={fontFamily.medium}
                textAnchor="middle"
                alignmentBaseline="central"
                opacity={0.78}
              >
                {CATEGORY_META[b.slice.category].label}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderRadius: radii.card,
    paddingHorizontal: spacing.xxl,
    gap: spacing.xs,
    elevation: 1,
  },
  emptyTitle: {
    fontFamily: fontFamily.semibold,
    fontSize: 16,
    color: colors.ink,
  },
  emptySub: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 19,
  },
});
