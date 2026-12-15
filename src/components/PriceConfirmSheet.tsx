import { X } from 'lucide-react-native';
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CURRENCY_SYMBOL } from '../config';
import { applyKeypadInput } from '../lib/budget';
import {
  formatMinorMoney,
  minorToKeypadString,
  parseKeypadToMinor,
} from '../lib/money';
import type { MonthItemViewModel } from '../lib/monthViewModel';
import { alpha, colors, fontFamily, radii, spacing } from '../theme';
import { IconButton } from './IconButton';
import { BlinkingCursor, Keypad } from './Keypad';
import { PillButton } from './PillButton';

interface PriceConfirmSheetProps {
  item: MonthItemViewModel | null;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (item: MonthItemViewModel, actualAmountMinor: number) => void;
}

function PriceConfirmSheetBody({
  item,
  loading = false,
  onClose,
  onConfirm,
}: {
  item: MonthItemViewModel;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (item: MonthItemViewModel, actualAmountMinor: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const [raw, setRaw] = useState(() =>
    minorToKeypadString(item.actualAmount ?? item.budgetedAmount),
  );
  const parsedMinor = parseKeypadToMinor(raw);

  return (
    <View
      style={[
        styles.sheet,
        { paddingBottom: Math.max(insets.bottom, spacing.xl) },
      ]}
    >
      <View style={styles.handle} />
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Actual price paid</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {item.name} · Budgeted {formatMinorMoney(item.budgetedAmount)}
          </Text>
        </View>
        <IconButton
          variant="ghost"
          size={44}
          accessibilityLabel="Cancel"
          onPress={() => {
            if (!loading) onClose();
          }}
        >
          <X size={20} color={colors.ink} />
        </IconButton>
      </View>

      <View style={styles.amountBox}>
        <Text style={styles.currency}>{CURRENCY_SYMBOL}</Text>
        <Text style={styles.amountText}>{raw || '0'}</Text>
        <BlinkingCursor height={34} />
      </View>

      <Keypad
        compact
        onKeyPress={(key) => {
          if (!loading) {
            setRaw((prev) => applyKeypadInput(prev, key));
          }
        }}
      />

      <PillButton
        label={`Mark bought (${formatMinorMoney(parsedMinor)})`}
        variant="ink"
        loading={loading}
        disabled={loading || parsedMinor <= 0}
        onPress={() => onConfirm(item, parsedMinor)}
        style={styles.confirmBtn}
      />
    </View>
  );
}

export function PriceConfirmSheet({
  item,
  loading = false,
  onClose,
  onConfirm,
}: PriceConfirmSheetProps) {
  if (!item) return null;

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={() => {
        if (!loading) onClose();
      }}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={styles.dismissArea}
          onPress={() => {
            if (!loading) onClose();
          }}
          accessibilityLabel="Close price confirmation"
        />
        <PriceConfirmSheetBody
          key={item.id}
          item={item}
          loading={loading}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: alpha.ink55,
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    backgroundColor: colors.lavender,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.md,
    elevation: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radii.pill,
    backgroundColor: alpha.ink24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 20,
    color: colors.ink,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    color: alpha.ink55,
  },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  currency: {
    fontFamily: fontFamily.semibold,
    fontSize: 28,
    color: alpha.ink55,
    marginRight: 4,
  },
  amountText: {
    fontFamily: fontFamily.bold,
    fontSize: 40,
    color: colors.ink,
    letterSpacing: -1,
  },
  confirmBtn: {
    marginTop: spacing.xs,
  },
});
