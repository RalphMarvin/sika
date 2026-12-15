import {
  AlertTriangle,
  Check,
  Clock,
  Cloud,
  MoreHorizontal,
} from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';

import { formatMinorMoney } from '../lib/money';
import type { MonthItemViewModel } from '../lib/monthViewModel';
import { alpha, colors, fontFamily, radii, spacing } from '../theme';
import { CATEGORY_META } from './categoryMeta';

interface ItemRowProps {
  item: MonthItemViewModel;
  onToggle: (item: MonthItemViewModel) => void;
  onOpenActions: (item: MonthItemViewModel) => void;
}

export function ItemRow({ item, onToggle, onOpenActions }: ItemRowProps) {
  const meta = CATEGORY_META[item.category];
  const checkScale = useSharedValue(1);

  useEffect(() => {
    checkScale.value = withSequence(
      withSpring(1.18, { damping: 10, stiffness: 260 }),
      withSpring(1, { damping: 12, stiffness: 220 }),
    );
  }, [item.purchased, checkScale]);

  const checkAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: checkScale.value }],
  }));

  const priceDisplay = item.purchased
    ? formatMinorMoney(item.actualAmount ?? item.budgetedAmount)
    : `${item.isEstimate ? '~' : ''}${formatMinorMoney(item.budgetedAmount)}`;

  const showOriginalDiff =
    item.purchased &&
    item.actualAmount !== null &&
    item.actualAmount !== item.budgetedAmount;

  const syncA11ySuffix =
    item.syncStatus === 'pending'
      ? ', pending sync'
      : item.syncStatus === 'failed'
        ? ', failed to sync'
        : '';

  return (
    <View style={[styles.card, item.purchased && styles.cardPurchased]}>
      <Pressable
        onPress={() => onToggle(item)}
        onLongPress={() => onOpenActions(item)}
        delayLongPress={320}
        disabled={item.isPending}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.purchased, busy: item.isPending }}
        accessibilityLabel={`${item.name}, ${meta.label}, ${priceDisplay}${item.purchased ? ', purchased' : ', to buy'}${syncA11ySuffix}. Long press for edit or delete.`}
        android_ripple={{ color: alpha.ink06 }}
        style={styles.rowPressable}
      >
        <View style={styles.checkboxHitArea}>
          <Animated.View
            style={[
              styles.checkbox,
              item.purchased && styles.checkboxChecked,
              checkAnimatedStyle,
            ]}
          >
            {item.purchased ? (
              <Check size={15} color={colors.ink} strokeWidth={3} />
            ) : null}
          </Animated.View>
        </View>

        <View style={styles.middle}>
          <View style={styles.nameRow}>
            <Text
              style={[styles.name, item.purchased && styles.namePurchased]}
              numberOfLines={1}
            >
              {item.name}
            </Text>
            {item.syncStatus === 'pending' ? (
              <View
                style={styles.syncIconWrap}
                accessible
                accessibilityLabel="Pending sync"
              >
                <Cloud size={14} color={colors.muted} strokeWidth={2.1} />
                <Clock
                  size={8}
                  color={colors.muted}
                  strokeWidth={2.6}
                  style={styles.syncClockBadge}
                />
              </View>
            ) : item.syncStatus === 'failed' ? (
              <View
                style={styles.syncIconWrap}
                accessible
                accessibilityLabel="Failed to sync"
              >
                <AlertTriangle size={14} color={colors.danger} strokeWidth={2.3} />
              </View>
            ) : null}
          </View>
          <View style={styles.metaRow}>
            <View style={[styles.chip, { backgroundColor: meta.color }]}>
              <Text style={styles.chipText}>{meta.label}</Text>
            </View>
            {item.note ? (
              <Text style={styles.note} numberOfLines={1}>
                {item.note}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.right}>
          <Text
            style={[styles.price, item.purchased && styles.pricePurchased]}
            numberOfLines={1}
          >
            {priceDisplay}
          </Text>
          {showOriginalDiff ? (
            <Text style={styles.plannedSub} numberOfLines={1}>
              plan {formatMinorMoney(item.budgetedAmount)}
            </Text>
          ) : item.isEstimate && !item.purchased ? (
            <Text style={styles.plannedSub}>est.</Text>
          ) : null}
        </View>
      </Pressable>

      <Pressable
        onPress={() => onOpenActions(item)}
        accessibilityRole="button"
        accessibilityLabel={`Edit or delete ${item.name}`}
        android_ripple={{ color: alpha.ink10, borderless: true }}
        style={({ pressed }) => [styles.moreBtn, pressed && styles.morePressed]}
      >
        <MoreHorizontal size={18} color={colors.muted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radii.row,
    overflow: 'hidden',
    elevation: 1,
  },
  cardPurchased: {
    opacity: 0.86,
  },
  rowPressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingLeft: spacing.sm,
    paddingRight: spacing.xs,
    minHeight: 72,
  },
  checkboxHitArea: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: radii.pill,
    borderWidth: 2,
    borderColor: alpha.ink24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  checkboxChecked: {
    backgroundColor: colors.lime,
    borderColor: colors.ink,
  },
  middle: {
    flex: 1,
    gap: 5,
    paddingRight: spacing.sm,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  syncIconWrap: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncClockBadge: {
    position: 'absolute',
    right: -1,
    bottom: 0,
    backgroundColor: colors.white,
    borderRadius: 6,
  },
  name: {
    flexShrink: 1,
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    color: colors.ink,
    letterSpacing: -0.2,
  },
  qtyBadge: {
    backgroundColor: alpha.ink06,
    borderRadius: radii.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  qtyBadgeText: {
    fontFamily: fontFamily.bold,
    fontSize: 11,
    color: colors.ink,
  },
  namePurchased: {
    textDecorationLine: 'line-through',
    color: colors.muted,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  chipText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11,
    color: colors.ink,
  },
  note: {
    flex: 1,
    fontFamily: fontFamily.regular,
    fontSize: 12,
    color: colors.muted,
  },
  right: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 74,
  },
  price: {
    fontFamily: fontFamily.bold,
    fontSize: 15,
    color: colors.ink,
    letterSpacing: -0.2,
  },
  pricePurchased: {
    color: colors.ink,
  },
  plannedSub: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  moreBtn: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  morePressed: {
    opacity: 0.6,
  },
});
