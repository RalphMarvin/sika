import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontFamily, radii, spacing } from '@/theme';
import { PillButton } from './PillButton';

interface EmptyStateCardProps {
  icon: React.ReactNode;
  badgeColor?: string;
  title: string;
  subtitle: string;
  actionLabel?: string;
  actionVariant?: 'lime' | 'lavender' | 'ink';
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export function EmptyStateCard({
  icon,
  badgeColor = colors.lime,
  title,
  subtitle,
  actionLabel,
  actionVariant = 'lime',
  onAction,
  secondaryLabel,
  onSecondaryAction,
}: EmptyStateCardProps) {
  return (
    <View style={styles.card}>
      <View style={[styles.badge, { backgroundColor: badgeColor }]}>{icon}</View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>

      {actionLabel && onAction ? (
        <PillButton
          label={actionLabel}
          variant={actionVariant}
          onPress={onAction}
          style={styles.btn}
        />
      ) : null}

      {secondaryLabel && onSecondaryAction ? (
        <PillButton
          label={secondaryLabel}
          variant="outline"
          onPress={onSecondaryAction}
          style={styles.btn}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.xxl,
    alignItems: 'center',
    gap: spacing.md,
    elevation: 2,
  },
  badge: {
    width: 64,
    height: 64,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 20,
    color: colors.ink,
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    textAlign: 'center',
  },
  btn: {
    alignSelf: 'stretch',
    marginTop: spacing.xs,
  },
});
