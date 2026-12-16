import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, Minus, Plus } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CATEGORY_META } from '@/components/categoryMeta';
import { IconButton } from '@/components/IconButton';
import { BlinkingCursor, Keypad } from '@/components/Keypad';
import { MoneyText } from '@/components/MoneyText';
import { OfflineBanner } from '@/components/OfflineBanner';
import { PillButton } from '@/components/PillButton';
import { useToast } from '@/components/Toast';
import { CURRENCY_SYMBOL } from '@/config';
import { useAuth } from '@/contexts/AuthContext';
import {
  useBudgetActions,
  useMonthData,
  useSelectedMonth,
  useSyncStatus,
} from '@/hooks';
import {
  applyKeypadInput,
  applyQuantityKeypadInput,
  normalizeQuantity,
  parseKeypadQuantity,
} from '@/lib/budget';
import { AppError } from '@/lib/errors';
import {
  formatMinorMoney,
  minorToKeypadString,
  multiplyMinor,
  parseKeypadToMinor,
} from '@/lib/money';
import { formatMonthName } from '@/lib/months';
import { BUDGET_CATEGORIES, type BudgetCategory } from '@/models';
import { getServiceContainer } from '@/services';
import { alpha, colors, fontFamily, radii, spacing } from '@/theme';

type ActiveKeypadField = 'price' | 'quantity' | null;

export default function ItemFormScreen() {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ id?: string }>();
  const editId = typeof params.id === 'string' ? params.id : undefined;

  const { monthKey } = useSelectedMonth();
  const { data } = useMonthData(monthKey);
  const { addItem, updateItem } = useBudgetActions();
  const { isOffline } = useSyncStatus();

  const existing = useMemo(
    () => (editId ? data?.items.find((t) => t.id === editId) : undefined),
    [editId, data?.items],
  );

  const nameInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [name, setName] = useState(existing?.name ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [rawPrice, setRawPrice] = useState(
    existing ? minorToKeypadString(existing.budgetedAmount) : '',
  );
  const [rawQty, setRawQty] = useState('1');
  const [isEstimate, setIsEstimate] = useState(existing?.isEstimate ?? false);
  const [category, setCategory] = useState<BudgetCategory>(
    existing?.category ?? 'food',
  );
  const [note, setNote] = useState(existing?.note ?? '');
  const [activeField, setActiveField] = useState<ActiveKeypadField>(
    editId ? 'price' : null,
  );
  const [addedBadge, setAddedBadge] = useState(false);
  const [itemsRetry, setItemsRetry] = useState(0);
  const [itemsStatus, setItemsStatus] = useState<{
    uid: string;
    attempt: number;
    loaded: boolean;
    error: string | null;
  } | null>(null);
  const currentItemsStatus = itemsStatus?.uid === user?.uid && itemsStatus?.attempt === itemsRetry
    ? itemsStatus
    : null;
  const itemsLoaded = currentItemsStatus?.loaded ?? false;
  const itemsError = currentItemsStatus?.error ?? null;

  useEffect(() => {
    if (!user?.uid) return;
    const uid = user.uid;
    const { repositories, localStore } = getServiceContainer();
    return repositories.item.subscribeAll(
      uid,
      (items, meta) => {
        if (!meta?.fromCache) {
          void localStore.setAllItemsCache(uid, items).catch(() => {
            setItemsStatus({
              uid,
              attempt: itemsRetry,
              loaded: true,
              error: 'Could not save item names for offline checks.',
            });
          });
          setItemsStatus({ uid, attempt: itemsRetry, loaded: true, error: null });
        }
      },
      (error) => {
        setItemsStatus({ uid, attempt: itemsRetry, loaded: false, error: error.userMessage });
      },
    );
  }, [user?.uid, itemsRetry]);

  // Hydrate form once if `existing` arrives asynchronously after mount.
  const hydratedRef = useRef(Boolean(existing));
  useEffect(() => {
    if (existing && !hydratedRef.current) {
      hydratedRef.current = true;
      setName(existing.name);
      setRawPrice(minorToKeypadString(existing.budgetedAmount));
      setRawQty('1');
      setIsEstimate(existing.isEstimate);
      setCategory(existing.category);
      setNote(existing.note ?? '');
    }
  }, [existing]);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) {
        clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const parsedUnitMinor = parseKeypadToMinor(rawPrice);
  const parsedQty = parseKeypadQuantity(rawQty);
  const effectiveQty = parsedQty > 0 ? parsedQty : 1;
  const totalMinor = multiplyMinor(parsedUnitMinor, effectiveQty);
  const canSave =
    (itemsLoaded || isOffline) &&
    name.trim().length > 0 && parsedUnitMinor > 0 && parsedQty >= 1;

  const handleStepQuantity = (delta: number) => {
    Haptics.selectionAsync().catch(() => {});
    const next = normalizeQuantity(effectiveQty + delta);
    setRawQty(String(next));
  };

  const handleKeypadPress = (key: string) => {
    if (activeField === 'quantity') {
      setRawQty((prev) => applyQuantityKeypadInput(prev, key));
    } else if (activeField === 'price') {
      setRawPrice((prev) => applyKeypadInput(prev, key));
    }
  };

  const commitItem = async () => {
    const trimmedName = name.trim();
    if (existing) {
      await updateItem(existing.id, {
        name: trimmedName,
        category,
        budgetedAmount: totalMinor,
        isEstimate,
        note: note.trim() ? note.trim() : null,
      });
    } else {
      await addItem(monthKey, {
        name: trimmedName,
        category,
        budgetedAmount: totalMinor,
        isEstimate,
        note: note.trim() || undefined,
      });
    }
    return trimmedName;
  };

  const handleSave = async () => {
    if (!canSave) return;
    try {
      const savedName = await commitItem();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      if (isOffline) {
        showToast("Saved on this device. Will sync when you're online.");
      } else if (existing) {
        showToast('Item updated.');
      } else {
        showToast(`Added "${savedName}" from ${formatMonthName(monthKey)} onward.`);
      }
      router.back();
    } catch (error) {
      if (error instanceof AppError && error.code === 'CONFLICT') {
        setNameError(error.userMessage);
      }
    }
  };

  const handleSaveAndAddAnother = async () => {
    if (!canSave || editId) return;
    try {
      await commitItem();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );

      // Clear name, price, qty, and note while keeping category & estimated toggle.
      setName('');
      setRawPrice('');
      setRawQty('1');
      setNote('');
      setActiveField(null);

      // Show a brief inline "Added" confirmation and refocus the name input with keyboard open.
      setAddedBadge(true);
      if (addedTimerRef.current) {
        clearTimeout(addedTimerRef.current);
      }
      addedTimerRef.current = setTimeout(() => {
        setAddedBadge(false);
        addedTimerRef.current = null;
      }, 1600);

      if (isOffline) {
        showToast("Saved on this device. Will sync when you're online.");
      }

      requestAnimationFrame(() => {
        nameInputRef.current?.focus();
      });
    } catch (error) {
      if (error instanceof AppError && error.code === 'CONFLICT') {
        setNameError(error.userMessage);
      }
    }
  };

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: Math.max(insets.top, spacing.lg) + spacing.sm,
          paddingBottom: Math.max(insets.bottom, spacing.lg),
        },
      ]}
    >
      {/* Header */}
      <View style={styles.header}>
        <IconButton
          variant="white"
          accessibilityLabel="Close item form"
          onPress={() => router.back()}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={2.2} />
        </IconButton>

        <Text style={styles.headerTitle}>
          {editId ? 'Edit item' : 'Add item'}
        </Text>

        {addedBadge ? (
          <View
            style={styles.addedPill}
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel="Item added"
          >
            <Check size={14} color={colors.ink} strokeWidth={2.6} />
            <Text style={styles.addedPillText}>Added</Text>
          </View>
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <OfflineBanner />

        {/* Name field */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Item name</Text>
          <TextInput
            ref={nameInputRef}
            autoFocus={!editId}
            value={name}
            onChangeText={(value) => {
              setName(value);
              setNameError(null);
            }}
            onFocus={() => setActiveField(null)}
            placeholder="e.g. Rice 5kg, Data bundle"
            placeholderTextColor={colors.muted}
            style={styles.input}
            returnKeyType="done"
            onSubmitEditing={() => {
              Keyboard.dismiss();
              setActiveField('price');
            }}
            accessibilityLabel="Item name"
          />
          {nameError ? (
            <Text style={styles.errorText} accessibilityRole="alert">
              {nameError}
            </Text>
          ) : null}
          {itemsError ? (
            <View>
              <Text style={styles.errorText} accessibilityRole="alert">
                {itemsError}
              </Text>
              <Pressable onPress={() => setItemsRetry((attempt) => attempt + 1)} accessibilityRole="button">
                <Text style={styles.label}>Retry checking item names</Text>
              </Pressable>
            </View>
          ) : !itemsLoaded && !isOffline ? (
            <Text style={styles.label}>Checking existing item names...</Text>
          ) : null}
        </View>

        {/* Unit price + Quantity side-by-side */}
        <View style={styles.priceQtyRow}>
          <View style={styles.priceCol}>
            <Text style={styles.label}>Unit price</Text>
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setActiveField('price');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Unit price ${rawPrice || '0'}. Tap to use numeric keypad.`}
              style={[
                styles.priceCard,
                activeField === 'price' && styles.fieldCardActive,
              ]}
            >
              <Text style={styles.currency}>{CURRENCY_SYMBOL}</Text>
              {rawPrice ? (
                <Text
                  style={styles.priceText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {rawPrice}
                </Text>
              ) : (
                <Text style={styles.pricePlaceholder}>0.00</Text>
              )}
              {activeField === 'price' ? <BlinkingCursor height={28} /> : null}
            </Pressable>
          </View>

          <View style={styles.qtyCol}>
            <Text style={styles.label}>Quantity</Text>
            <View
              style={[
                styles.qtyCard,
                activeField === 'quantity' && styles.fieldCardActive,
              ]}
            >
              <Pressable
                onPress={() => handleStepQuantity(-1)}
                disabled={effectiveQty <= 1}
                accessibilityRole="button"
                accessibilityLabel="Decrease quantity"
                android_ripple={{ color: alpha.ink10, borderless: true }}
                style={({ pressed }) => [
                  styles.qtyStepBtn,
                  effectiveQty <= 1 && styles.qtyStepDisabled,
                  pressed && styles.pressed,
                ]}
              >
                <Minus size={18} color={colors.ink} strokeWidth={2.4} />
              </Pressable>

              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setActiveField('quantity');
                }}
                accessibilityRole="button"
                accessibilityLabel={`Quantity ${rawQty || '0'}. Tap to type quantity.`}
                style={styles.qtyValueBtn}
              >
                <Text
                  style={[
                    styles.qtyValueText,
                    !rawQty && styles.qtyPlaceholder,
                  ]}
                  numberOfLines={1}
                >
                  {rawQty || '1'}
                </Text>
                {activeField === 'quantity' ? (
                  <BlinkingCursor height={24} />
                ) : null}
              </Pressable>

              <Pressable
                onPress={() => handleStepQuantity(1)}
                accessibilityRole="button"
                accessibilityLabel="Increase quantity"
                android_ripple={{ color: alpha.ink10, borderless: true }}
                style={({ pressed }) => [
                  styles.qtyStepBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Plus size={18} color={colors.ink} strokeWidth={2.4} />
              </Pressable>
            </View>
          </View>
        </View>

        {/* Auto-calculated Total banner */}
        <View
          style={styles.totalCard}
          accessible
          accessibilityLabel={`Calculated total ${formatMinorMoney(totalMinor)}, ${effectiveQty} times ${formatMinorMoney(parsedUnitMinor)}`}
        >
          <View style={styles.totalLeft}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalFormula}>
              {effectiveQty} × {formatMinorMoney(parsedUnitMinor)}
            </Text>
          </View>
          <MoneyText amountMinor={totalMinor} size="medium" tone="light" />
        </View>

        {/* Custom keypad */}
        {activeField !== null ? (
          <Keypad compact onKeyPress={handleKeypadPress} />
        ) : null}

        {/* Estimated price toggle */}
        <View style={styles.toggleRow}>
          <View style={styles.toggleText}>
            <Text style={styles.toggleTitle}>Estimated price</Text>
            <Text style={styles.toggleSub}>
              Shows a ~ prefix and asks actual price when ticked
            </Text>
          </View>
          <Switch
            value={isEstimate}
            onValueChange={setIsEstimate}
            trackColor={{ false: alpha.ink16, true: colors.ink }}
            thumbColor={isEstimate ? colors.lime : colors.white}
            accessibilityLabel="Estimated price toggle"
          />
        </View>

        {/* Category chips */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Category</Text>
          <View style={styles.chipsWrap}>
            {BUDGET_CATEGORIES.map((cat) => {
              const active = category === cat;
              const meta = CATEGORY_META[cat];
              return (
                <Pressable
                  key={cat}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setCategory(cat);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  android_ripple={{ color: alpha.ink10 }}
                  style={[
                    styles.catChip,
                    { backgroundColor: meta.color },
                    active && styles.catChipActive,
                  ]}
                >
                  <Text style={styles.catChipText}>{meta.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Optional note */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Note (optional)</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            onFocus={() => setActiveField(null)}
            placeholder="Brand, size, or store reminder"
            placeholderTextColor={colors.muted}
            style={styles.input}
            returnKeyType="done"
            onSubmitEditing={() => Keyboard.dismiss()}
            accessibilityLabel="Optional note"
          />
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {!editId ? (
          <PillButton
            label="Save & add another"
            variant="lime"
            disabled={!canSave}
            onPress={handleSaveAndAddAnother}
          />
        ) : null}
        <PillButton
          label={
            editId
              ? `Save changes (${formatMinorMoney(totalMinor)})`
              : `Save item (${formatMinorMoney(totalMinor)})`
          }
          variant="ink"
          disabled={!canSave}
          onPress={handleSave}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.lavender,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.md,
  },
  headerTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    color: colors.ink,
    letterSpacing: -0.3,
  },
  headerSpacer: {
    width: 48,
  },
  addedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.lime,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  addedPillText: {
    fontFamily: fontFamily.bold,
    fontSize: 12,
    color: colors.ink,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  label: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: alpha.ink55,
    marginLeft: spacing.xs,
  },
  errorText: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: colors.danger,
    marginLeft: spacing.xs,
  },
  input: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    color: colors.ink,
    elevation: 1,
  },
  priceQtyRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  priceCol: {
    flex: 1.25,
    gap: spacing.xs,
  },
  qtyCol: {
    flex: 1,
    gap: spacing.xs,
  },
  priceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderRadius: radii.row,
    minHeight: 62,
    paddingHorizontal: spacing.md,
    borderWidth: 2,
    borderColor: 'transparent',
    elevation: 1,
  },
  qtyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderRadius: radii.row,
    minHeight: 62,
    paddingHorizontal: spacing.xs,
    borderWidth: 2,
    borderColor: 'transparent',
    elevation: 1,
  },
  fieldCardActive: {
    borderColor: colors.ink,
  },
  currency: {
    fontFamily: fontFamily.semibold,
    fontSize: 22,
    color: colors.muted,
    marginRight: 3,
  },
  priceText: {
    fontFamily: fontFamily.bold,
    fontSize: 28,
    color: colors.ink,
    letterSpacing: -0.8,
  },
  pricePlaceholder: {
    fontFamily: fontFamily.bold,
    fontSize: 28,
    color: alpha.ink24,
    letterSpacing: -0.8,
  },
  qtyStepBtn: {
    width: 44,
    height: 48,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyStepDisabled: {
    opacity: 0.3,
  },
  qtyValueBtn: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyValueText: {
    fontFamily: fontFamily.bold,
    fontSize: 24,
    color: colors.ink,
    letterSpacing: -0.4,
  },
  qtyPlaceholder: {
    color: alpha.ink24,
  },
  pressed: {
    opacity: 0.7,
  },
  totalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.ink,
    borderRadius: radii.row,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    elevation: 2,
  },
  totalLeft: {
    gap: 2,
  },
  totalLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.lime,
  },
  totalFormula: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: alpha.white65,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderRadius: radii.row,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
    elevation: 1,
  },
  toggleText: {
    flex: 1,
    gap: 2,
  },
  toggleTitle: {
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  toggleSub: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    color: colors.muted,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  catChip: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  catChipActive: {
    borderColor: colors.ink,
  },
  catChipText: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.ink,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
});
