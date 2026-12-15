import { Sparkles } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatMinorMoney } from '@/lib/money';
import { formatMonthName } from '@/lib/months';
import type { MonthKey } from '@/models';
import { colors, fontFamily, radii, spacing } from '@/theme';
import { PillButton } from './PillButton';

interface RolloverBannerProps {
  monthKey: MonthKey;
  previousBudgetMinor: number;
  copying: boolean;
  onCopy: () => void;
}

export function RolloverBanner({
  monthKey,
  previousBudgetMinor,
  copying,
  onCopy,
}: RolloverBannerProps) {
  const monthName = formatMonthName(monthKey);
  const formatted = formatMinorMoney(previousBudgetMinor);

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.iconWrap}>
          <Sparkles size={18} color={colors.ink} strokeWidth={2.2} />
        </View>
        <Text style={styles.text}>
          No budget set for {monthName}. Use last month’s budget ({formatted})?
        </Text>
      </View>

      <PillButton
        label={`Use ${formatted}`}
        variant="ink"
        loading={copying}
        disabled={copying}
        onPress={onCopy}
        style={styles.btn}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.lavender,
    borderRadius: radii.row,
    padding: spacing.lg,
    gap: spacing.md,
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
  },
  btn: {
    minHeight: 48,
  },
});
