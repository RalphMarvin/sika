import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Minus, Plus } from 'lucide-react-native';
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
import { useBudgetActions, useMonthData, useSelectedMonth } from '@/hooks';
import {
  applyKeypadInput,
  applyQuantityKeypadInput,
  normalizeQuantity,
  parseKeypadQuantity,
} from '@/lib/budget';
import {
  formatMinorMoney,
  minorToKeypadString,
  multiplyMinor,
  parseKeypadToMinor,
} from '@/lib/money';
import { formatMonthName } from '@/lib/months';
import { BUDGET_CATEGORIES, type BudgetCategory } from '@/models';
import { alpha, colors, fontFamily, radii, spacing } from '@/theme';

type ActiveKeypadField = 'price' | 'quantity' | null;

export default function ItemFormScreen() {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ id?: string }>();
  const editId = typeof params.id === 'string' ? params.id : undefined;

  const { monthKey } = useSelectedMonth();
  const { data } = useMonthData(monthKey);
  const { addItem, updateItem } = useBudgetActions();

  const existing = useMemo(
    () => (editId ? data?.items.find((t) => t.id === editId) : undefined),
    [editId, data?.items],
  );

  const [name, setName] = useState(existing?.name ?? '');
  const [rawPrice, setRawPrice] = useState(
    existing ? minorToKeypadString(existing.budgetedAmount) : '',
  );
  const [rawQty, setRawQty] = useState('1');
  const [isEstimate, setIsEstimate] = useState(existing?.isEstimate ?? false);
  const [category, setCategory] = useState<BudgetCategory>(
    existing?.category ?? 'food',
  );
  const [note, setNote] = useState(existing?.note ?? '');
  const [activeField, setActiveField] = useState<ActiveKeypadField>('price');
  const [saving, setSaving] = useState(false);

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

  const parsedUnitMinor = parseKeypadToMinor(rawPrice);
  const parsedQty = parseKeypadQuantity(rawQty);
  const effectiveQty = parsedQty > 0 ? parsedQty : 1;
  const totalMinor = multiplyMinor(parsedUnitMinor, effectiveQty);
  const canSave =
    !saving && name.trim().length > 0 && parsedUnitMinor > 0 && parsedQty >= 1;

  const handleStepQuantity = (delta: number) => {
    if (saving) return;
    Haptics.selectionAsync().catch(() => {});
    const next = normalizeQuantity(effectiveQty + delta);
    setRawQty(String(next));
  };

  const handleKeypadPress = (key: string) => {
    if (saving) return;
    if (activeField === 'quantity') {
      setRawQty((prev) => applyQuantityKeypadInput(prev, key));
    } else if (activeField === 'price') {
      setRawPrice((prev) => applyKeypadInput(prev, key));
    }
  };

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      if (existing) {
        await updateItem(existing.id, {
          name: name.trim(),
          category,
          budgetedAmount: totalMinor,
          isEstimate,
          note: note.trim() ? note.trim() : null,
        });
        showToast('Item updated.');
      } else {
        await addItem(monthKey, {
          name: name.trim(),
          category,
          budgetedAmount: totalMinor,
          isEstimate,
          note: note.trim() || undefined,
        });
        showToast(`Added "${name.trim()}" from ${formatMonthName(monthKey)} onward.`);
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      router.back();
    } catch {
      // Error snackbar already triggered by useBudgetActions.
    } finally {
      setSaving(false);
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
          onPress={() => {
            if (!saving) router.back();
          }}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={2.2} />
        </IconButton>

        <Text style={styles.headerTitle}>
          {editId ? 'Edit item' : 'Add item'}
        </Text>

        <View style={styles.headerSpacer} />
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
            value={name}
            onChangeText={setName}
            editable={!saving}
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
        </View>

        {/* Unit price + Quantity side-by-side */}
        <View style={styles.priceQtyRow}>
          <View style={styles.priceCol}>
            <Text style={styles.label}>Unit price</Text>
            <Pressable
              onPress={() => {
                if (saving) return;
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
                disabled={effectiveQty <= 1 || saving}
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
                  if (saving) return;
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
                disabled={saving}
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
            disabled={saving}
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
                  disabled={saving}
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
            editable={!saving}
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
        <PillButton
          label={
            editId
              ? `Save changes (${formatMinorMoney(totalMinor)})`
              : `Save item (${formatMinorMoney(totalMinor)})`
          }
          variant="ink"
          loading={saving}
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
  },
});
