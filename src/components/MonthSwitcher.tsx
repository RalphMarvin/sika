import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatMonthLabel } from '../lib/months';
import type { MonthKey } from '../models';
import { alpha, colors, fontFamily, radii, spacing } from '../theme';

interface MonthSwitcherProps {
  monthKey: MonthKey;
  onPrev: () => void;
  onNext: () => void;
  surface?: 'white' | 'lavender';
}

export function MonthSwitcher({
  monthKey,
  onPrev,
  onNext,
  surface = 'white',
}: MonthSwitcherProps) {
  const bg = surface === 'white' ? colors.white : alpha.ink06;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: bg, elevation: surface === 'white' ? 2 : 0 },
      ]}
    >
      <Pressable
        onPress={onPrev}
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        android_ripple={{ color: alpha.ink10, borderless: true }}
        style={({ pressed }) => [styles.arrowBtn, pressed && styles.pressed]}
      >
        <ChevronLeft size={20} color={colors.ink} strokeWidth={2.2} />
      </Pressable>

      <Text style={styles.label} accessibilityLiveRegion="polite">
        {formatMonthLabel(monthKey)}
      </Text>

      <Pressable
        onPress={onNext}
        accessibilityRole="button"
        accessibilityLabel="Next month"
        android_ripple={{ color: alpha.ink10, borderless: true }}
        style={({ pressed }) => [styles.arrowBtn, pressed && styles.pressed]}
      >
        <ChevronRight size={20} color={colors.ink} strokeWidth={2.2} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.xs,
    minHeight: 48,
  },
  arrowBtn: {
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.65,
  },
  label: {
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    color: colors.ink,
    letterSpacing: -0.2,
    paddingHorizontal: spacing.sm,
  },
});
