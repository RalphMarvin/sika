import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Calendar, ShoppingBag } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BubbleChart } from '@/components/BubbleChart';
import { CATEGORY_META } from '@/components/categoryMeta';
import { EmptyStateCard } from '@/components/EmptyStateCard';
import { ErrorCard } from '@/components/ErrorCard';
import { IconButton } from '@/components/IconButton';
import { MoneyText } from '@/components/MoneyText';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { OfflineBanner } from '@/components/OfflineBanner';
import { RolloverBanner } from '@/components/RolloverBanner';
import { OverviewSkeleton } from '@/components/Skeletons';
import { useToast } from '@/components/Toast';
import { useBudgetActions, useMonthData, useSelectedMonth } from '@/hooks';
import { formatMinorMoney } from '@/lib/money';
import { formatMonthName, formatShortDate, isValidMonthKey } from '@/lib/months';
import { alpha, colors, fontFamily, radii, spacing } from '@/theme';

export default function OverviewScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { showToast } = useToast();
  const [showPicker, setShowPicker] = useState(false);
  const [copyingBudget, setCopyingBudget] = useState(false);

  const { month: monthParam } = useLocalSearchParams<{ month?: string }>();
  const { monthKey, prev, next, set: setSelectedMonth } = useSelectedMonth();

  useEffect(() => {
    if (monthParam && isValidMonthKey(monthParam)) {
      setSelectedMonth(monthParam);
    }
  }, [monthParam, setSelectedMonth]);

  const { data, loading, error, retry } = useMonthData(monthKey);
  const { copyPreviousMonthBudget } = useBudgetActions();

  const chartWidth = Math.min(width - spacing.xl * 2, 380);
  const monthName = formatMonthName(monthKey);

  const handleCopyPreviousBudget = async () => {
    if (!data?.previousMonthBudget || copyingBudget) return;
    setCopyingBudget(true);
    try {
      await copyPreviousMonthBudget(monthKey, data.previousMonthBudget.totalBudget);
      showToast(
        `${monthName} budget set to ${formatMinorMoney(data.previousMonthBudget.totalBudget)}.`,
      );
    } catch {
      // Error snackbar already triggered by useBudgetActions.
    } finally {
      setCopyingBudget(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: Math.max(insets.top, spacing.lg) + spacing.sm },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top section on pastel background */}
        <View style={styles.topSection}>
          <View style={styles.header}>
            <IconButton
              variant="white"
              accessibilityLabel="Back to home"
              onPress={() => router.navigate('/(app)/(tabs)')}
            >
              <ArrowLeft size={20} color={colors.ink} strokeWidth={2.2} />
            </IconButton>

            <Text style={styles.headerTitle}>Overview</Text>

            <IconButton
              variant={showPicker ? 'dark' : 'white'}
              accessibilityLabel="Pick month"
              onPress={() => setShowPicker((prevOpen) => !prevOpen)}
            >
              <Calendar
                size={20}
                color={showPicker ? colors.white : colors.ink}
                strokeWidth={2.1}
              />
            </IconButton>
          </View>

          <OfflineBanner />

          {showPicker ? (
            <MonthSwitcher monthKey={monthKey} onPrev={prev} onNext={next} />
          ) : null}

          {data && data.budget === null && data.previousMonthBudget !== null ? (
            <RolloverBanner
              monthKey={monthKey}
              previousBudgetMinor={data.previousMonthBudget.totalBudget}
              copying={copyingBudget}
              onCopy={handleCopyPreviousBudget}
            />
          ) : null}
        </View>

        {loading ? (
          <OverviewSkeleton />
        ) : error ? (
          <View style={styles.topSection}>
            <ErrorCard message={error.userMessage} onRetry={retry} />
          </View>
        ) : data && data.items.length === 0 ? (
          <View style={styles.topSection}>
            <EmptyStateCard
              icon={<ShoppingBag size={26} color={colors.ink} strokeWidth={2.2} />}
              badgeColor={colors.lavender}
              title="No spending to show yet"
              subtitle={`Add budget items and tick them off in ${monthName} to see your category breakdown here.`}
              actionLabel="Add your first item"
              actionVariant="lime"
              onAction={() => router.push('/item-form')}
            />
          </View>
        ) : data ? (
          <>
            <View style={styles.topSection}>
              <View style={styles.spendingBlock}>
                <Text style={styles.spendingLabel}>Spending in {monthName}</Text>
                <MoneyText amountMinor={data.summary.used} size="hero" tone="dark" />
              </View>

              <BubbleChart
                slices={data.categoryBreakdown}
                width={chartWidth}
                height={240}
              />
            </View>

            {/* Dark bottom sheet: Purchased this month */}
            <View
              style={[
                styles.darkSheet,
                { paddingBottom: Math.max(insets.bottom, spacing.lg) + 104 },
              ]}
            >
              <View style={styles.dragHandle} />

              <View style={styles.sheetHeader}>
                <Text style={styles.sheetTitle}>Purchased this month</Text>
                <Text style={styles.sheetCount}>
                  {data.purchasedItems.length}{' '}
                  {data.purchasedItems.length === 1 ? 'item' : 'items'}
                </Text>
              </View>

              {data.purchasedItems.length === 0 ? (
                <View style={styles.emptyDark}>
                  <Text style={styles.emptyDarkText}>
                    No items purchased in {monthName} yet.
                  </Text>
                </View>
              ) : (
                <View style={styles.txList}>
                  {data.purchasedItems.map((item) => {
                    const meta = CATEGORY_META[item.category];
                    const Icon = meta.icon;
                    const paidMinor = item.actualAmount ?? item.budgetedAmount;
                    const dateLabel = formatShortDate(item.purchasedAt);

                    return (
                      <View key={item.id} style={styles.txRow}>
                        <View
                          style={[
                            styles.txIconCircle,
                            { backgroundColor: meta.color },
                          ]}
                        >
                          <Icon size={18} color={colors.ink} strokeWidth={2.2} />
                        </View>

                        <View style={styles.txInfo}>
                          <Text style={styles.txName} numberOfLines={1}>
                            {item.name}
                          </Text>
                          <Text style={styles.txSub} numberOfLines={1}>
                            {meta.label}
                            {dateLabel ? ` · ${dateLabel}` : ''}
                          </Text>
                        </View>

                        <Text style={styles.txPrice}>
                          {formatMinorMoney(paidMinor)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    gap: spacing.xl,
  },
  topSection: {
    paddingHorizontal: spacing.xl,
    gap: spacing.lg,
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
  spendingBlock: {
    gap: 2,
    marginTop: spacing.xs,
  },
  spendingLabel: {
    fontFamily: fontFamily.medium,
    fontSize: 15,
    color: colors.muted,
  },
  darkSheet: {
    flex: 1,
    minHeight: 280,
    backgroundColor: colors.ink,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.lg,
    elevation: 12,
  },
  dragHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radii.pill,
    backgroundColor: alpha.white18,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    color: colors.white,
    letterSpacing: -0.3,
  },
  sheetCount: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    color: alpha.white65,
  },
  emptyDark: {
    backgroundColor: alpha.white08,
    borderRadius: radii.row,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyDarkText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    color: alpha.white65,
  },
  txList: {
    gap: spacing.sm,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: alpha.white08,
    borderRadius: radii.row,
    padding: spacing.md,
    gap: spacing.md,
  },
  txIconCircle: {
    width: 42,
    height: 42,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txInfo: {
    flex: 1,
    gap: 2,
  },
  txName: {
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    color: colors.white,
  },
  txSub: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: alpha.white65,
  },
  txPrice: {
    fontFamily: fontFamily.bold,
    fontSize: 15,
    color: colors.success,
    letterSpacing: -0.2,
  },
});
