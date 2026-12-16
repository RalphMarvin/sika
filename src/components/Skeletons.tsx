import React, { useEffect } from 'react';
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { alpha, colors, radii, spacing } from '@/theme';

interface SkeletonBoxProps {
  width?: DimensionValue;
  height: number;
  borderRadius?: number;
  tone?: 'light' | 'dark';
  style?: StyleProp<ViewStyle>;
}

function SkeletonBox({
  width = '100%',
  height,
  borderRadius = radii.md,
  tone = 'light',
  style,
}: SkeletonBoxProps) {
  const opacity = useSharedValue(0.45);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.85, { duration: 650 }),
        withTiming(0.45, { duration: 650 }),
      ),
      -1,
      false,
    );
  }, [opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: tone === 'dark' ? alpha.white12 : alpha.ink10,
        },
        animStyle,
        style,
      ]}
    />
  );
}

export function NotificationsSkeleton() {
  return (
    <View style={styles.stack} accessibilityLabel="Loading notifications">
      <SkeletonBox width={80} height={14} borderRadius={radii.pill} />
      <SkeletonBox height={108} borderRadius={radii.card} />
      <SkeletonBox height={108} borderRadius={radii.card} />
      <SkeletonBox height={108} borderRadius={radii.card} />
    </View>
  );
}

export function HomeSkeleton() {
  return (
    <View style={styles.stack} accessibilityLabel="Loading home overview">
      <View style={styles.heroCard}>
        <SkeletonBox width={120} height={16} tone="dark" borderRadius={radii.pill} />
        <SkeletonBox width={210} height={44} tone="dark" borderRadius={radii.sm} />
        <SkeletonBox height={56} tone="dark" borderRadius={radii.md} />
        <SkeletonBox height={6} tone="dark" borderRadius={radii.pill} />
        <SkeletonBox width={200} height={28} tone="dark" borderRadius={radii.pill} />
      </View>

      <View style={styles.row}>
        <SkeletonBox height={58} borderRadius={radii.pill} style={styles.flex1} />
        <SkeletonBox height={58} borderRadius={radii.pill} style={styles.flex1} />
      </View>

      <View style={styles.row}>
        <SkeletonBox height={120} borderRadius={radii.card} style={styles.flex2} />
        <SkeletonBox height={120} borderRadius={radii.card} style={styles.flex1} />
      </View>
    </View>
  );
}

export function ItemsSkeleton() {
  return (
    <View style={styles.stack} accessibilityLabel="Loading budget items">
      <SkeletonBox height={64} borderRadius={radii.row} />
      <View style={styles.chipRow}>
        <SkeletonBox width={68} height={42} borderRadius={radii.pill} />
        <SkeletonBox width={82} height={42} borderRadius={radii.pill} />
        <SkeletonBox width={84} height={42} borderRadius={radii.pill} />
      </View>
      <View style={styles.rowsGap}>
        <SkeletonBox height={72} borderRadius={radii.row} />
        <SkeletonBox height={72} borderRadius={radii.row} />
        <SkeletonBox height={72} borderRadius={radii.row} />
        <SkeletonBox height={72} borderRadius={radii.row} />
      </View>
    </View>
  );
}

export function OverviewSkeleton() {
  return (
    <View style={styles.overviewWrap} accessibilityLabel="Loading month overview">
      <View style={styles.overviewTop}>
        <SkeletonBox width={140} height={16} borderRadius={radii.pill} />
        <SkeletonBox width={190} height={44} borderRadius={radii.sm} />
        <View style={styles.bubbleCluster}>
          <SkeletonBox width={116} height={116} borderRadius={999} />
          <SkeletonBox width={86} height={86} borderRadius={999} />
          <SkeletonBox width={68} height={68} borderRadius={999} />
        </View>
      </View>
      <View style={styles.darkSheet}>
        <SkeletonBox width={170} height={20} tone="dark" borderRadius={radii.pill} />
        <SkeletonBox height={64} tone="dark" borderRadius={radii.row} />
        <SkeletonBox height={64} tone="dark" borderRadius={radii.row} />
        <SkeletonBox height={64} tone="dark" borderRadius={radii.row} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.lg,
  },
  heroCard: {
    backgroundColor: colors.ink,
    borderRadius: radii.card,
    padding: spacing.xxl,
    gap: spacing.lg,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  rowsGap: {
    gap: spacing.sm,
  },
  flex1: {
    flex: 1,
  },
  flex2: {
    flex: 2,
  },
  overviewWrap: {
    gap: spacing.xl,
  },
  overviewTop: {
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  bubbleCluster: {
    height: 220,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  darkSheet: {
    backgroundColor: colors.ink,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    padding: spacing.xl,
    gap: spacing.md,
    minHeight: 280,
  },
});
