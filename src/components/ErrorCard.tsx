import { AlertCircle, RefreshCw } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { alpha, colors, fontFamily, radii, spacing } from '@/theme';
import { PillButton } from './PillButton';

interface ErrorCardProps {
  title?: string;
  message: string;
  onRetry: () => void;
}

export function ErrorCard({
  title = 'Couldn’t load your budget',
  message,
  onRetry,
}: ErrorCardProps) {
  return (
    <View style={styles.card} accessibilityRole="alert">
      <View style={styles.iconBadge}>
        <AlertCircle size={26} color={colors.danger} strokeWidth={2.2} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      <PillButton
        label="Retry"
        variant="ink"
        icon={<RefreshCw size={16} color={colors.white} strokeWidth={2.2} />}
        onPress={onRetry}
        style={styles.retryBtn}
      />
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
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: radii.pill,
    backgroundColor: alpha.danger18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    color: colors.ink,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  message: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    textAlign: 'center',
  },
  retryBtn: {
    alignSelf: 'stretch',
    marginTop: spacing.xs,
  },
});
