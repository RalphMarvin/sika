import { router } from 'expo-router';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CATEGORY_META } from '@/components/categoryMeta';
import { EmptyStateCard } from '@/components/EmptyStateCard';
import { ErrorCard } from '@/components/ErrorCard';
import { IconButton } from '@/components/IconButton';
import { MoneyText } from '@/components/MoneyText';
import { OfflineBanner } from '@/components/OfflineBanner';
import { PillButton } from '@/components/PillButton';
import { RolloverBanner } from '@/components/RolloverBanner';
import { HomeSkeleton } from '@/components/Skeletons';
import { FailedSyncBanner, SyncStatusChip } from '@/components/SyncStatusChip';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/contexts/AuthContext';
import {
  useBudgetActions,
  useMonthData,
  useSelectedMonth,
  useUnreadNotificationCount,
} from '@/hooks';
import { getUserInitial } from '@/lib/authValidation';
import { formatMinorMoney } from '@/lib/money';
import { formatMonthName } from '@/lib/months';
import { alpha, colors, fontFamily, radii, spacing, typography } from '@/theme';

function extractFirstName(fullName: string | null | undefined): string | null {
  const trimmed = fullName?.trim();
  if (!trimmed) return null;
  const first = trimmed.split(/\s+/)[0];
  return first || null;
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const { monthKey } = useSelectedMonth();
  const { data, loading, error, retry } = useMonthData(monthKey);
  const { copyPreviousMonthBudget } = useBudgetActions();
  const unreadCount = useUnreadNotificationCount();

  const [copyingBudget, setCopyingBudget] = useState(false);

  const displayName = profile?.name ?? user?.displayName;
  const firstName = extractFirstName(displayName);
  const userInitial = getUserInitial(displayName, profile?.email ?? user?.email);

  const percentUsed = data?.summary.percentUsed ?? 0;
  const progress = useSharedValue(0);
  useEffect(() => {
    const clamped = Math.max(0, Math.min(100, percentUsed));
    progress.value = withTiming(clamped, { duration: 480 });
  }, [percentUsed, progress]);

  const progressBarStyle = useAnimatedStyle(() => ({
    width: `${progress.value}%`,
  }));

  const monthName = formatMonthName(monthKey);

  const handleCopyPreviousBudget = async () => {
    if (!data?.previousMonthBudget || copyingBudget) return;
    setCopyingBudget(true);
    try {
      await copyPreviousMonthBudget(monthKey, data.previousMonthBudget.totalBudget);
      showToast(`${monthName} budget set to ${formatMinorMoney(data.previousMonthBudget.totalBudget)}.`);
    } catch {
      // Error toast already shown by useBudgetActions.
    } finally {
      setCopyingBudget(false);
    }
  };

  const isBrandNewUser =
    data !== null &&
    data.budget === null &&
    data.previousMonthBudget === null &&
    data.items.length === 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(insets.top, spacing.lg) + spacing.sm,
          paddingBottom: Math.max(insets.bottom, spacing.lg) + 104,
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top row: Avatar, sync status, Bell */}
      <View style={styles.topRow}>
        <View style={styles.avatarWrap}>
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Open account settings"
            android_ripple={{ color: alpha.ink10 }}
            style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
          >
            <Text style={styles.avatarText}>{userInitial}</Text>
          </Pressable>
        </View>

        <View style={styles.topActions}>
          <SyncStatusChip />

          <View style={styles.bellWrap}>
            <IconButton
              variant="white"
              accessibilityLabel={
                unreadCount > 0
                  ? `Notifications, ${unreadCount} unread ${unreadCount === 1 ? 'notification' : 'notifications'}`
                  : 'Notifications'
              }
              onPress={() => router.push('/notifications')}
            >
              <Bell size={20} color={colors.ink} strokeWidth={2} />
            </IconButton>
            {unreadCount > 0 ? (
              <View
                pointerEvents="none"
                style={styles.unreadBadge}
                accessibilityLabel={`${unreadCount} unread ${unreadCount === 1 ? 'notification' : 'notifications'}`}
              >
                <Text style={styles.unreadBadgeText}>
                  {unreadCount > 9 ? '9+' : String(unreadCount)}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      <OfflineBanner />
      <FailedSyncBanner />

      {/* Greeting + big screen title */}
      <View style={styles.greetingBlock}>
        {firstName ? (
          <Text style={styles.greeting}>Hi, {firstName}</Text>
        ) : null}
        <Text style={styles.title}>{'Your Budget\nOverview'}</Text>
      </View>

      {loading ? (
        <HomeSkeleton />
      ) : error ? (
        <ErrorCard message={error.userMessage} onRetry={retry} />
      ) : isBrandNewUser ? (
        <EmptyStateCard
          icon={<Wallet size={28} color={colors.ink} strokeWidth={2.2} />}
          badgeColor={colors.lime}
          title="Create your first budget"
          subtitle={`Set how much you want to spend in ${monthName}, then add your repeating shopping and bills list.`}
          actionLabel="Create budget"
          actionVariant="lime"
          onAction={() => router.push('/create-budget')}
          secondaryLabel="Add your first item"
          onSecondaryAction={() => router.push('/item-form')}
        />
      ) : data ? (
        <>
          {/* Month rollover prompt when no budget doc exists yet */}
          {data.budget === null && data.previousMonthBudget !== null ? (
            <RolloverBanner
              monthKey={monthKey}
              previousBudgetMinor={data.previousMonthBudget.totalBudget}
              copying={copyingBudget}
              onCopy={handleCopyPreviousBudget}
            />
          ) : null}

          {/* Black hero card */}
          <View style={styles.heroCard}>
            <View style={styles.heroHeader}>
              <Text style={styles.heroLabel}>{monthName} Budget</Text>
              <IconButton
                variant="ghost"
                size={44}
                accessibilityLabel={`View ${monthName} spending overview`}
                onPress={() => router.navigate('/(app)/(tabs)/overview')}
                style={styles.heroArrowBtn}
              >
                <ArrowUpRight size={20} color={colors.white} strokeWidth={2.2} />
              </IconButton>
            </View>

            <MoneyText amountMinor={data.summary.budget} size="hero" tone="light" />

            {/* Three clearly labelled figures: Budget, Used, Left */}
            <View style={styles.metricsRow}>
              <View style={styles.metricCol}>
                <Text style={styles.metricLabel}>Budget</Text>
                <Text style={styles.metricValue} numberOfLines={1}>
                  {formatMinorMoney(data.summary.budget)}
                </Text>
              </View>

              <View style={styles.metricDivider} />

              <View style={styles.metricCol}>
                <Text style={styles.metricLabel}>Used</Text>
                <Text style={styles.metricValue} numberOfLines={1}>
                  {formatMinorMoney(data.summary.used)}
                </Text>
              </View>

              <View style={styles.metricDivider} />

              <View style={styles.metricCol}>
                <Text style={styles.metricLabel}>Left</Text>
                <Text
                  style={[
                    styles.metricValue,
                    {
                      color:
                        data.summary.left < 0
                          ? colors.danger
                          : data.summary.isDangerUsage
                            ? colors.danger
                            : colors.success,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {formatMinorMoney(data.summary.left)}
                </Text>
              </View>
            </View>

            {/* Slim animated progress bar */}
            <View style={styles.progressTrack}>
              <Animated.View
                style={[
                  styles.progressFill,
                  {
                    backgroundColor: data.summary.isDangerUsage
                      ? colors.danger
                      : colors.lime,
                  },
                  progressBarStyle,
                ]}
              />
            </View>

            {/* Usage status pill */}
            <View
              style={[
                styles.usagePill,
                data.summary.isDangerUsage && styles.usagePillDanger,
              ]}
            >
              <Text
                style={[
                  styles.usagePillText,
                  data.summary.isDangerUsage && styles.usagePillTextDanger,
                ]}
              >
                {data.budget === null
                  ? `No budget set for ${monthName} yet`
                  : `You've used ${data.summary.percentUsed}% of this month's budget`}
              </Text>
            </View>
          </View>

          {/* Planned > Budget warning banner */}
          {data.summary.isPlannedOverBudget ? (
            <View style={styles.warningBanner} accessibilityRole="alert">
              <AlertTriangle size={18} color={colors.danger} strokeWidth={2.2} />
              <Text style={styles.warningText}>
                Planned items ({formatMinorMoney(data.summary.planned)}) exceed your budget by{' '}
                {formatMinorMoney(data.summary.planned - data.summary.budget)}.
              </Text>
            </View>
          ) : null}

          {/* Primary actions row: Create budget (lime) + Budget items (lavender) */}
          <View style={styles.actionsRow}>
            <PillButton
              label="Create budget"
              variant="lime"
              icon={<SlidersHorizontal size={18} color={colors.ink} strokeWidth={2.2} />}
              onPress={() => router.push('/create-budget')}
              style={styles.actionBtn}
            />
            <PillButton
              label="Budget items"
              variant="lavender"
              icon={<ShoppingBag size={18} color={colors.ink} strokeWidth={2.2} />}
              onPress={() => router.navigate('/(app)/(tabs)/items')}
              style={styles.actionBtn}
            />
          </View>

          {/* Bottom row: Recently bought + dashed Add item tile (or empty items CTA) */}
          {data.items.length === 0 ? (
            <EmptyStateCard
              icon={<ShoppingBag size={26} color={colors.ink} strokeWidth={2.2} />}
              badgeColor={colors.lavender}
              title="Add your first item"
              subtitle="Items you add repeat every month automatically so you only set up your list once."
              actionLabel="Add item"
              actionVariant="ink"
              onAction={() => router.push('/item-form')}
            />
          ) : (
            <View style={styles.bottomRow}>
              <View style={styles.recentCardWrap}>
                <Pressable
                  onPress={() => router.navigate('/(app)/(tabs)/overview')}
                  accessibilityRole="button"
                  accessibilityLabel="Recently bought items. Tap to view month overview."
                  android_ripple={{ color: alpha.ink06 }}
                  style={({ pressed }) => [
                    styles.recentCard,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.recentHeader}>
                    <Text style={styles.recentTitle}>Recently bought</Text>
                    <Text style={styles.recentCount}>
                      {data.summary.purchasedCount}/{data.summary.totalCount}
                    </Text>
                  </View>

                  {data.recentPurchased.length === 0 ? (
                    <Text style={styles.recentEmpty}>Nothing ticked yet</Text>
                  ) : (
                    <View style={styles.avatarStrip}>
                      {data.recentPurchased.map((item) => {
                        const meta = CATEGORY_META[item.category];
                        const Icon = meta.icon;
                        return (
                          <View
                            key={item.id}
                            style={[
                              styles.recentCircle,
                              { backgroundColor: meta.color },
                            ]}
                          >
                            <Icon size={17} color={colors.ink} strokeWidth={2.2} />
                          </View>
                        );
                      })}
                    </View>
                  )}
                </Pressable>
              </View>

              <View style={styles.addTileWrap}>
                <Pressable
                  onPress={() => router.push('/item-form')}
                  accessibilityRole="button"
                  accessibilityLabel="Add new budget item"
                  android_ripple={{ color: alpha.ink06 }}
                  style={({ pressed }) => [styles.addTile, pressed && styles.pressed]}
                >
                  <View style={styles.addPlusCircle}>
                    <Plus size={20} color={colors.ink} strokeWidth={2.4} />
                  </View>
                  <Text style={styles.addTileLabel}>Add item</Text>
                </Pressable>
              </View>
            </View>
          )}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.xl,
    gap: spacing.xl,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    overflow: 'hidden',
    backgroundColor: colors.lavender,
    elevation: 2,
  },
  avatar: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fontFamily.bold,
    fontSize: 16,
    color: colors.ink,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  bellWrap: {
    position: 'relative',
  },
  unreadBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    borderWidth: 2,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    fontFamily: fontFamily.extrabold,
    fontSize: 10,
    color: colors.ink,
    lineHeight: 12,
  },
  greetingBlock: {
    gap: 2,
  },
  greeting: {
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    color: colors.muted,
    letterSpacing: -0.2,
  },
  title: {
    ...typography.screenTitle,
    color: colors.ink,
  },
  heroCard: {
    backgroundColor: colors.ink,
    borderRadius: radii.card,
    padding: spacing.xxl,
    gap: spacing.lg,
    elevation: 6,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabel: {
    fontFamily: fontFamily.medium,
    fontSize: 15,
    color: alpha.white65,
  },
  heroArrowBtn: {
    backgroundColor: alpha.white12,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: alpha.white08,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  metricCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  metricDivider: {
    width: 1,
    height: 26,
    backgroundColor: alpha.white12,
  },
  metricLabel: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: alpha.white65,
  },
  metricValue: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    color: colors.white,
    letterSpacing: -0.2,
  },
  progressTrack: {
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: alpha.white12,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  usagePill: {
    alignSelf: 'flex-start',
    backgroundColor: alpha.white12,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  usagePillDanger: {
    backgroundColor: colors.danger,
  },
  usagePillText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    color: colors.white,
  },
  usagePillTextDanger: {
    color: colors.white,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: alpha.danger18,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  warningText: {
    flex: 1,
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.danger,
    lineHeight: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  actionBtn: {
    flex: 1,
  },
  bottomRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  recentCardWrap: {
    flex: 2,
    borderRadius: radii.card,
    overflow: 'hidden',
    backgroundColor: colors.white,
    elevation: 2,
  },
  recentCard: {
    flex: 1,
    padding: spacing.lg,
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 120,
  },
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recentTitle: {
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  recentCount: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    color: colors.muted,
  },
  recentEmpty: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    color: colors.muted,
  },
  avatarStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recentCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addTileWrap: {
    flex: 1,
    borderRadius: radii.card,
    overflow: 'hidden',
  },
  addTile: {
    flex: 1,
    minHeight: 120,
    borderRadius: radii.card,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: alpha.ink24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.md,
  },
  addPlusCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 1,
  },
  addTileLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.ink,
  },
  pressed: {
    opacity: 0.8,
  },
});
