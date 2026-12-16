import { router, useFocusEffect } from 'expo-router';
import { Check, ShoppingBag, Sparkles, Utensils } from 'lucide-react-native';
import React, { useCallback } from 'react';
import {
  BackHandler,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PillButton } from '@/components/PillButton';
import { CURRENCY_SYMBOL } from '@/config';
import { formatMinorMoney } from '@/lib/money';
import { alpha, colors, fontFamily, radii, spacing, typography } from '@/theme';

export default function LandingScreen() {
  const insets = useSafeAreaInsets();

  // On Android, pressing the hardware back button from the Landing screen exits the app cleanly.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        BackHandler.exitApp();
        return true;
      });
      return () => sub.remove();
    }, []),
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(insets.top, spacing.xl) + spacing.md,
          paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.lg,
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top wordmark */}
      <Animated.View entering={FadeInDown.duration(420)} style={styles.brandRow}>
        <View style={styles.wordmarkPill}>
          <View style={styles.wordmarkDot} />
          <Text style={styles.wordmark}>Sika</Text>
        </View>
      </Animated.View>

      {/* Decorative pastel bubbles + mini black balance card echoing Home */}
      <Animated.View
        entering={FadeInDown.delay(110).duration(520)}
        style={styles.heroCanvas}
        accessible
        accessibilityLabel="Sika budget preview illustration"
      >
        {/* Pastel category bubbles */}
        <View style={[styles.bubble, styles.bubbleLime]}>
          <Utensils size={22} color={colors.ink} strokeWidth={2.2} />
          <Text style={styles.bubblePct}>38%</Text>
        </View>

        <View style={[styles.bubble, styles.bubbleLavender]}>
          <ShoppingBag size={20} color={colors.ink} strokeWidth={2.2} />
          <Text style={styles.bubblePct}>24%</Text>
        </View>

        <View style={[styles.bubble, styles.bubblePink]}>
          <Sparkles size={18} color={colors.ink} strokeWidth={2.2} />
        </View>

        <View style={[styles.bubble, styles.bubbleSky]}>
          <Check size={18} color={colors.ink} strokeWidth={2.6} />
        </View>

        {/* Mini black balance card */}
        <View style={styles.miniCard}>
          <View style={styles.miniCardTop}>
            <Text style={styles.miniCardLabel}>Monthly Budget</Text>
            <View style={styles.miniChip}>
              <Text style={styles.miniChipText}>62% left</Text>
            </View>
          </View>

          <View style={styles.miniAmountRow}>
            <Text style={styles.miniCurrency}>{CURRENCY_SYMBOL}</Text>
            <Text style={styles.miniAmount}>1,250</Text>
            <Text style={styles.miniDecimals}>.00</Text>
          </View>

          <View style={styles.miniProgressTrack}>
            <View style={styles.miniProgressFill} />
          </View>

          <View style={styles.miniFooterRow}>
            <Text style={styles.miniMeta}>Used {formatMinorMoney(47500)}</Text>
            <Text style={[styles.miniMeta, styles.miniMetaLeft]}>
              Left {formatMinorMoney(77500)}
            </Text>
          </View>
        </View>
      </Animated.View>

      {/* Copy & actions */}
      <Animated.View
        entering={FadeInUp.delay(220).duration(480)}
        style={styles.bottomBlock}
      >
        <View style={styles.copyBlock}>
          <Text style={styles.tagline}>{'Plan it.\nTick it.\nKeep it.'}</Text>
          <Text style={styles.subtitle}>
            A calm monthly budget tracker for recurring essentials, real prices
            paid, and what is left to spend.
          </Text>
        </View>

        <View style={styles.actions}>
          <PillButton
            label="Create account"
            variant="lime"
            onPress={() => router.push('/(auth)/sign-up')}
          />
          <PillButton
            label="I already have an account"
            variant="outline"
            onPress={() => router.push('/(auth)/sign-in')}
          />
        </View>
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    justifyContent: 'space-between',
    gap: spacing.xxl,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  wordmarkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.ink,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    borderRadius: radii.pill,
  },
  wordmarkDot: {
    width: 10,
    height: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
  },
  wordmark: {
    fontFamily: fontFamily.extrabold,
    fontSize: 18,
    letterSpacing: -0.4,
    color: colors.white,
  },
  heroCanvas: {
    minHeight: 270,
    justifyContent: 'flex-end',
    paddingTop: 56,
    position: 'relative',
  },
  bubble: {
    position: 'absolute',
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  bubbleLime: {
    width: 84,
    height: 84,
    backgroundColor: colors.lime,
    top: 4,
    left: 6,
    gap: 2,
  },
  bubbleLavender: {
    width: 74,
    height: 74,
    backgroundColor: colors.lavender,
    top: 0,
    right: 22,
    gap: 2,
  },
  bubblePink: {
    width: 50,
    height: 50,
    backgroundColor: colors.pink,
    top: 46,
    left: 102,
  },
  bubbleSky: {
    width: 44,
    height: 44,
    backgroundColor: colors.sky,
    top: 66,
    right: 6,
  },
  bubblePct: {
    fontFamily: fontFamily.bold,
    fontSize: 12,
    color: colors.ink,
  },
  miniCard: {
    backgroundColor: colors.ink,
    borderRadius: radii.card,
    padding: spacing.xl,
    gap: spacing.md,
    elevation: 8,
    marginTop: 42,
  },
  miniCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  miniCardLabel: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    color: alpha.white65,
  },
  miniChip: {
    backgroundColor: alpha.lime22,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  miniChipText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11,
    color: colors.lime,
  },
  miniAmountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  miniCurrency: {
    fontFamily: fontFamily.semibold,
    fontSize: 22,
    color: alpha.white65,
    marginRight: 2,
  },
  miniAmount: {
    fontFamily: fontFamily.bold,
    fontSize: 34,
    letterSpacing: -1,
    color: colors.white,
  },
  miniDecimals: {
    fontFamily: fontFamily.semibold,
    fontSize: 18,
    color: alpha.white65,
  },
  miniProgressTrack: {
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: alpha.white12,
    overflow: 'hidden',
  },
  miniProgressFill: {
    width: '38%',
    height: '100%',
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
  },
  miniFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  miniMeta: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: alpha.white65,
  },
  miniMetaLeft: {
    color: colors.success,
    fontFamily: fontFamily.semibold,
  },
  bottomBlock: {
    gap: spacing.xl,
  },
  copyBlock: {
    gap: spacing.md,
  },
  tagline: {
    ...typography.screenTitle,
    fontSize: 38,
    lineHeight: 44,
    color: colors.ink,
  },
  subtitle: {
    ...typography.body,
    color: colors.muted,
  },
  actions: {
    gap: spacing.md,
  },
});
