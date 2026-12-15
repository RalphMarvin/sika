import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  AlertTriangle,
  DollarSign,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CATEGORY_META } from '@/components/categoryMeta';
import { EmptyStateCard } from '@/components/EmptyStateCard';
import { ErrorCard } from '@/components/ErrorCard';
import { ItemRow } from '@/components/ItemRow';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { OfflineBanner } from '@/components/OfflineBanner';
import { PriceConfirmSheet } from '@/components/PriceConfirmSheet';
import { RolloverBanner } from '@/components/RolloverBanner';
import { ItemsSkeleton } from '@/components/Skeletons';
import { FailedSyncBanner, SyncStatusChip } from '@/components/SyncStatusChip';
import { useToast } from '@/components/Toast';
import { useBudgetActions, useMonthData, useSelectedMonth } from '@/hooks';
import { formatMinorMoney } from '@/lib/money';
import { formatMonthName } from '@/lib/months';
import type { MonthItemViewModel } from '@/lib/monthViewModel';
import { alpha, colors, fontFamily, radii, spacing, typography } from '@/theme';

type FilterMode = 'all' | 'to_buy' | 'bought';

const FILTERS: { id: FilterMode; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'to_buy', label: 'To buy' },
  { id: 'bought', label: 'Bought' },
];

export default function ItemsScreen() {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const [filter, setFilter] = useState<FilterMode>('all');
  const [confirmItem, setConfirmItem] = useState<MonthItemViewModel | null>(null);
  const [confirmingPrice, setConfirmingPrice] = useState(false);
  const [actionItem, setActionItem] = useState<MonthItemViewModel | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [copyingBudget, setCopyingBudget] = useState(false);

  const { monthKey, prev, next } = useSelectedMonth();
  const { data, loading, error, retry } = useMonthData(monthKey);
  const {
    markPurchased,
    unmarkPurchased,
    removeItem,
    copyPreviousMonthBudget,
  } = useBudgetActions();

  const allItems = useMemo(() => data?.items ?? [], [data?.items]);
  const summary = data?.summary;

  const filteredItems = useMemo(() => {
    if (filter === 'to_buy') return allItems.filter((i) => !i.purchased);
    if (filter === 'bought') return allItems.filter((i) => i.purchased);
    return allItems;
  }, [allItems, filter]);

  const handleToggle = (item: MonthItemViewModel) => {
    if (item.isPending) return;

    if (item.purchased) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      unmarkPurchased(monthKey, item.id).catch(() => {});
      return;
    }

    if (item.isEstimate) {
      Haptics.selectionAsync().catch(() => {});
      setConfirmItem(item);
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    markPurchased(monthKey, item.id, item.budgetedAmount).catch(() => {});
  };

  const handleConfirmPrice = async (
    item: MonthItemViewModel,
    actualAmountMinor: number,
  ) => {
    if (confirmingPrice) return;
    setConfirmingPrice(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      await markPurchased(monthKey, item.id, actualAmountMinor);
      setConfirmItem(null);
    } catch {
      // Error snackbar already triggered by useBudgetActions.
    } finally {
      setConfirmingPrice(false);
    }
  };

  const handleDelete = async (item: MonthItemViewModel) => {
    if (deletingItem) return;
    setDeletingItem(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
      () => {},
    );
    try {
      await removeItem(item.id, monthKey);
      setActionItem(null);
      showToast(`Removed "${item.name}" from ${monthName} onward.`);
    } catch {
      // Error snackbar already triggered by useBudgetActions.
    } finally {
      setDeletingItem(false);
    }
  };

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

  const monthName = formatMonthName(monthKey);

  const listHeader = (
    <View style={styles.headerBlock}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>Budget items</Text>
        <SyncStatusChip />
      </View>

      <OfflineBanner />
      <FailedSyncBanner />

      <MonthSwitcher monthKey={monthKey} onPrev={prev} onNext={next} />

      {data && data.budget === null && data.previousMonthBudget !== null ? (
        <RolloverBanner
          monthKey={monthKey}
          previousBudgetMinor={data.previousMonthBudget.totalBudget}
          copying={copyingBudget}
          onCopy={handleCopyPreviousBudget}
        />
      ) : null}

      {loading ? (
        <ItemsSkeleton />
      ) : error ? (
        <ErrorCard message={error.userMessage} onRetry={retry} />
      ) : summary ? (
        <>
          {/* Summary strip */}
          <View style={styles.summaryStrip}>
            <View style={styles.summaryCol}>
              <Text style={styles.summaryLabel}>Planned</Text>
              <Text
                style={[
                  styles.summaryValue,
                  summary.isPlannedOverBudget && { color: colors.danger },
                ]}
                numberOfLines={1}
              >
                {formatMinorMoney(summary.planned)}
              </Text>
            </View>

            <View style={styles.summaryDivider} />

            <View style={styles.summaryCol}>
              <Text style={styles.summaryLabel}>Purchased</Text>
              <Text style={styles.summaryValue} numberOfLines={1}>
                {formatMinorMoney(summary.used)}
              </Text>
            </View>

            <View style={styles.summaryDivider} />

            <View style={styles.summaryCol}>
              <Text style={styles.summaryLabel}>Remaining</Text>
              <Text
                style={[
                  styles.summaryValue,
                  summary.left < 0 && { color: colors.danger },
                ]}
                numberOfLines={1}
              >
                {formatMinorMoney(summary.left)}
              </Text>
            </View>
          </View>

          {summary.isPlannedOverBudget ? (
            <View style={styles.warningBanner} accessibilityRole="alert">
              <AlertTriangle size={16} color={colors.danger} strokeWidth={2.2} />
              <Text style={styles.warningText}>
                Planned total exceeds {monthName} budget (
                {formatMinorMoney(summary.budget)}).
              </Text>
            </View>
          ) : null}

          {/* Filter chips */}
          <View style={styles.filterRow} accessibilityRole="tablist">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <View
                  key={f.id}
                  style={[styles.filterChipWrap, active && styles.filterChipActive]}
                >
                  <Pressable
                    onPress={() => setFilter(f.id)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    android_ripple={{
                      color: active ? alpha.white18 : alpha.ink10,
                    }}
                    style={styles.filterChipPressable}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={loading || error ? [] : filteredItems}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={listHeader}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingTop: Math.max(insets.top, spacing.lg) + spacing.sm,
            paddingBottom: Math.max(insets.bottom, spacing.lg) + 172,
          },
        ]}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          loading || error ? undefined : allItems.length === 0 ? (
            <EmptyStateCard
              icon={<ShoppingBag size={26} color={colors.ink} strokeWidth={2.2} />}
              badgeColor={colors.lime}
              title="Add your first item"
              subtitle={`Items you add in ${monthName} automatically repeat every month afterwards.`}
              actionLabel="Add item"
              actionVariant="lime"
              onAction={() => router.push('/item-form')}
            />
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No items here</Text>
              <Text style={styles.emptySub}>
                {filter === 'bought'
                  ? `Tick items off as you buy them in ${monthName}.`
                  : `Everything for ${monthName} is already bought!`}
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <ItemRow
            item={item}
            onToggle={handleToggle}
            onOpenActions={setActionItem}
          />
        )}
        showsVerticalScrollIndicator={false}
      />

      {/* Floating lime "+ Add item" button */}
      <View
        pointerEvents="box-none"
        style={[
          styles.fabOuter,
          { bottom: Math.max(insets.bottom, spacing.md) + 78 },
        ]}
      >
        <View style={styles.fabWrap}>
          <Pressable
            onPress={() => router.push('/item-form')}
            accessibilityRole="button"
            accessibilityLabel="Add budget item"
            android_ripple={{ color: alpha.ink10 }}
            style={({ pressed }) => [styles.fabPressable, pressed && styles.pressed]}
          >
            <Plus size={20} color={colors.ink} strokeWidth={2.5} />
            <Text style={styles.fabText}>Add item</Text>
          </Pressable>
        </View>
      </View>

      {/* Optional actual-price confirm sheet */}
      <PriceConfirmSheet
        item={confirmItem}
        loading={confirmingPrice}
        onClose={() => setConfirmItem(null)}
        onConfirm={handleConfirmPrice}
      />

      {/* Edit / Delete action sheet */}
      <Modal
        visible={Boolean(actionItem)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => {
          if (!deletingItem) setActionItem(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={styles.modalDismiss}
            onPress={() => {
              if (!deletingItem) setActionItem(null);
            }}
            accessibilityLabel="Close item actions"
          />
          {actionItem ? (
            <View
              style={[
                styles.actionSheet,
                { paddingBottom: Math.max(insets.bottom, spacing.xl) },
              ]}
            >
              <View style={styles.handle} />
              <Text style={styles.actionTitle} numberOfLines={1}>
                {actionItem.name}
              </Text>
              <Text style={styles.actionSub}>
                {CATEGORY_META[actionItem.category].label} · Budgeted{' '}
                {formatMinorMoney(actionItem.budgetedAmount)}
              </Text>

              <View style={styles.actionList}>
                {actionItem.purchased ? (
                  <Pressable
                    disabled={deletingItem}
                    onPress={() => {
                      const target = actionItem;
                      setActionItem(null);
                      setConfirmItem(target);
                    }}
                    accessibilityRole="button"
                    android_ripple={{ color: alpha.ink06 }}
                    style={styles.actionRow}
                  >
                    <DollarSign size={20} color={colors.ink} />
                    <Text style={styles.actionRowText}>
                      Edit actual price paid
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  disabled={deletingItem}
                  onPress={() => {
                    const id = actionItem.id;
                    setActionItem(null);
                    router.push({ pathname: '/item-form', params: { id } });
                  }}
                  accessibilityRole="button"
                  android_ripple={{ color: alpha.ink06 }}
                  style={styles.actionRow}
                >
                  <Pencil size={20} color={colors.ink} />
                  <Text style={styles.actionRowText}>Edit item template</Text>
                </Pressable>

                <Pressable
                  disabled={deletingItem}
                  onPress={() => handleDelete(actionItem)}
                  accessibilityRole="button"
                  android_ripple={{ color: alpha.danger18 }}
                  style={styles.actionRow}
                >
                  {deletingItem ? (
                    <ActivityIndicator size="small" color={colors.danger} />
                  ) : (
                    <Trash2 size={20} color={colors.danger} />
                  )}
                  <Text style={[styles.actionRowText, { color: colors.danger }]}>
                    {deletingItem
                      ? 'Removing item...'
                      : `Delete from ${monthName} onward`}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  listContent: {
    paddingHorizontal: spacing.xl,
  },
  headerBlock: {
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    ...typography.screenTitle,
    color: colors.ink,
  },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radii.row,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    elevation: 2,
  },
  summaryCol: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  summaryDivider: {
    width: 1,
    height: 28,
    backgroundColor: alpha.ink10,
  },
  summaryLabel: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: colors.muted,
  },
  summaryValue: {
    fontFamily: fontFamily.bold,
    fontSize: 15,
    color: colors.ink,
    letterSpacing: -0.2,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: alpha.danger18,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  warningText: {
    flex: 1,
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    color: colors.danger,
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  filterChipWrap: {
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    overflow: 'hidden',
    elevation: 1,
  },
  filterChipActive: {
    backgroundColor: colors.ink,
  },
  filterChipPressable: {
    minHeight: 42,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipText: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.ink,
  },
  filterChipTextActive: {
    color: colors.white,
  },
  separator: {
    height: spacing.sm,
  },
  emptyCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.xxl,
    alignItems: 'center',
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
  },
  fabOuter: {
    position: 'absolute',
    right: spacing.xl,
  },
  fabWrap: {
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    overflow: 'hidden',
    elevation: 6,
  },
  fabPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xl,
    minHeight: 52,
  },
  fabText: {
    fontFamily: fontFamily.bold,
    fontSize: 15,
    color: colors.ink,
  },
  pressed: {
    opacity: 0.85,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: alpha.ink55,
    justifyContent: 'flex-end',
  },
  modalDismiss: {
    flex: 1,
  },
  actionSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.xs,
    elevation: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radii.pill,
    backgroundColor: alpha.ink16,
    marginBottom: spacing.sm,
  },
  actionTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 20,
    color: colors.ink,
  },
  actionSub: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    color: colors.muted,
    marginBottom: spacing.sm,
  },
  actionList: {
    gap: spacing.xs,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
  },
  actionRowText: {
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    color: colors.ink,
  },
});
