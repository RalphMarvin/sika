import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { ArrowLeft, Settings2 } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/IconButton';
import { BlinkingCursor, Keypad } from '@/components/Keypad';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { OfflineBanner } from '@/components/OfflineBanner';
import { PillButton } from '@/components/PillButton';
import { useToast } from '@/components/Toast';
import { CURRENCY_SYMBOL } from '@/config';
import { useAuth } from '@/contexts/AuthContext';
import { useBudgetActions, useMonthData, useSelectedMonth, useSyncStatus } from '@/hooks';
import { applyKeypadInput } from '@/lib/budget';
import {
  formatMinorMoney,
  minorToKeypadString,
  parseKeypadToMinor,
} from '@/lib/money';
import { formatMonthName, shiftMonthKey } from '@/lib/months';
import { getServiceContainer } from '@/services';
import { useSessionStateStore } from '@/store/sessionStateStore';
import { alpha, colors, fontFamily, radii, spacing } from '@/theme';

export default function CreateBudgetScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { monthKey: selectedMonth, set: setSelectedMonth } = useSelectedMonth();
  const { saveBudget } = useBudgetActions();
  const { isOffline } = useSyncStatus();

  const [targetMonth, setTargetMonth] = useState(selectedMonth);
  const [rawAmount, setRawAmount] = useState('');

  // Track which month's initial budget value has already been pre-filled
  // so live updates never overwrite what the user is actively typing.
  const prefilledMonthRef = useRef<string | null>(null);
  const userEditedRef = useRef(false);

  const { data, loading } = useMonthData(targetMonth);

  useEffect(() => {
    if (loading || !data) return;
    if (prefilledMonthRef.current === targetMonth) return;
    prefilledMonthRef.current = targetMonth;
    if (!userEditedRef.current) {
      const existingMinor = data.budget?.totalBudget ?? 0;
      setRawAmount(existingMinor > 0 ? minorToKeypadString(existingMinor) : '');
    }
  }, [targetMonth, data, loading]);

  const handleShiftMonth = (delta: number) => {
    const nextMonth = shiftMonthKey(targetMonth, delta);
    prefilledMonthRef.current = null;
    userEditedRef.current = false;
    setRawAmount('');
    setTargetMonth(nextMonth);
  };

  const plannedMinor = data?.summary.planned ?? 0;
  const parsedMinor = parseKeypadToMinor(rawAmount);

  const handleSave = async () => {
    if (parsedMinor <= 0) return;
    try {
      await saveBudget(targetMonth, parsedMinor);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      setSelectedMonth(targetMonth);
      showToast(
        isOffline
          ? "Saved on this device. Will sync when you're online."
          : `${formatMonthName(targetMonth)} budget saved (${formatMinorMoney(parsedMinor)}).`,
      );
      if (user?.uid) {
        const { localStore, notificationScheduler } = getServiceContainer();
        if (!localStore.getState(user.uid).notificationPrompted) {
          const permStatus = await notificationScheduler
            .getPermissionStatus()
            .catch(() => 'denied' as const);
          if (permStatus === 'undetermined') {
            useSessionStateStore.getState().setPendingNotificationPrompt(true);
          }
        }
      }
      router.back();
    } catch {
      // Error snackbar already triggered by useBudgetActions.
    }
  };

  const handleMatchPlanned = () => {
    if (plannedMinor <= 0) return;
    Haptics.selectionAsync().catch(() => {});
    userEditedRef.current = true;
    setRawAmount(minorToKeypadString(plannedMinor));
  };

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: Math.max(insets.top, spacing.lg) + spacing.sm,
          paddingBottom: Math.max(insets.bottom, spacing.xl),
        },
      ]}
    >
      {/* Header */}
      <View style={styles.header}>
        <IconButton
          variant="white"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={2.2} />
        </IconButton>

        <Text style={styles.headerTitle}>Create budget</Text>

        <IconButton
          variant="white"
          accessibilityLabel="Match planned items total"
          onPress={handleMatchPlanned}
        >
          <Settings2 size={20} color={colors.ink} strokeWidth={2.1} />
        </IconButton>
      </View>

      <View style={styles.monthWrap}>
        <OfflineBanner />
      </View>

      {/* Month selector pill */}
      <View style={styles.monthWrap}>
        <MonthSwitcher
          monthKey={targetMonth}
          onPrev={() => handleShiftMonth(-1)}
          onNext={() => handleShiftMonth(1)}
          surface="white"
        />
      </View>

      {/* Big amount display with blinking cursor */}
      <View style={styles.amountSection}>
        <View
          style={styles.amountRow}
          accessible
          accessibilityLabel={`Budget amount ${formatMinorMoney(parsedMinor)}`}
        >
          <Text style={styles.currency}>{CURRENCY_SYMBOL}</Text>
          {rawAmount ? (
            <Text style={styles.amountText} numberOfLines={1} adjustsFontSizeToFit>
              {rawAmount}
            </Text>
          ) : (
            <Text style={styles.placeholderText}>0.00</Text>
          )}
          <BlinkingCursor height={44} />
        </View>

        {/* Planned items hint pill */}
        <Pressable
          onPress={handleMatchPlanned}
          disabled={loading || plannedMinor <= 0}
          accessibilityRole="button"
          accessibilityLabel={`Planned items total is ${formatMinorMoney(plannedMinor)}. Tap to fill this amount.`}
          android_ripple={{ color: alpha.ink10 }}
          style={({ pressed }) => [styles.hintPill, pressed && styles.pressed]}
        >
          <Text style={styles.hintText}>
            {loading
              ? 'Loading planned items...'
              : `Planned items total: ${formatMinorMoney(plannedMinor)}`}
          </Text>
        </Pressable>
      </View>

      {/* Custom numeric keypad + Save button */}
      <View style={styles.bottomSection}>
        <Keypad
          onKeyPress={(key) => {
            userEditedRef.current = true;
            setRawAmount((prev) => applyKeypadInput(prev, key));
          }}
        />

        <PillButton
          label="Save budget"
          variant="ink"
          disabled={parsedMinor <= 0}
          onPress={handleSave}
          style={styles.saveBtn}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.lavender,
    paddingHorizontal: spacing.xl,
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    color: colors.ink,
    letterSpacing: -0.3,
  },
  monthWrap: {
    marginTop: spacing.md,
  },
  amountSection: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  currency: {
    fontFamily: fontFamily.semibold,
    fontSize: 34,
    color: alpha.ink55,
    marginRight: 6,
  },
  amountText: {
    fontFamily: fontFamily.bold,
    fontSize: 52,
    color: colors.ink,
    letterSpacing: -1.6,
  },
  placeholderText: {
    fontFamily: fontFamily.bold,
    fontSize: 52,
    color: alpha.ink24,
    letterSpacing: -1.6,
  },
  hintPill: {
    backgroundColor: colors.white,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    elevation: 1,
  },
  hintText: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.ink,
  },
  pressed: {
    opacity: 0.8,
  },
  bottomSection: {
    gap: spacing.lg,
  },
  saveBtn: {
    marginTop: spacing.xs,
  },
});
