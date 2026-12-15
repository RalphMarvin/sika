import React from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { splitMinorMoney } from '../lib/money';
import { alpha, colors, typography } from '../theme';

interface MoneyTextProps {
  /** Amount in integer minor units (e.g. cents/pesewas). */
  amountMinor: number;
  size?: 'hero' | 'large' | 'medium';
  tone?: 'dark' | 'light' | 'danger' | 'success';
  prefix?: string;
  style?: StyleProp<TextStyle>;
}

export function MoneyText({
  amountMinor,
  size = 'hero',
  tone = 'dark',
  prefix = '',
  style,
}: MoneyTextProps) {
  const parts = splitMinorMoney(amountMinor);

  const mainColor =
    tone === 'light'
      ? colors.white
      : tone === 'danger'
        ? colors.danger
        : tone === 'success'
          ? colors.success
          : colors.ink;

  const decimalColor =
    tone === 'light'
      ? alpha.white45
      : tone === 'danger'
        ? colors.danger
        : tone === 'success'
          ? colors.success
          : colors.muted;

  const mainStyle =
    size === 'hero'
      ? typography.heroNumber
      : size === 'large'
        ? styles.largeMain
        : styles.mediumMain;

  const decStyle =
    size === 'hero'
      ? typography.heroDecimals
      : size === 'large'
        ? styles.largeDec
        : styles.mediumDec;

  return (
    <Text style={[mainStyle, { color: mainColor }, style]} numberOfLines={1} adjustsFontSizeToFit>
      {prefix}
      {parts.sign}
      {parts.currency}
      {parts.whole}
      <Text style={[decStyle, { color: decimalColor }]}>{parts.decimals}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  largeMain: {
    fontFamily: typography.heroNumber.fontFamily,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -1,
  },
  largeDec: {
    fontFamily: typography.heroDecimals.fontFamily,
    fontSize: 20,
    lineHeight: 24,
  },
  mediumMain: {
    fontFamily: typography.sectionTitle.fontFamily,
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: -0.4,
  },
  mediumDec: {
    fontFamily: typography.caption.fontFamily,
    fontSize: 13,
    lineHeight: 18,
  },
});
