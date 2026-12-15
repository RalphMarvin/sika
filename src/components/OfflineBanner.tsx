import { WifiOff } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useSyncStatus } from '@/hooks/useSyncStatus';
import { alpha, colors, fontFamily, radii, spacing } from '@/theme';

export function OfflineBanner() {
  const { isOffline } = useSyncStatus();
  if (!isOffline) return null;

  return (
    <View
      style={styles.banner}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      accessibilityLabel="You're offline. Changes are saved on this device and will sync when you're back online."
    >
      <WifiOff size={16} color={colors.white} strokeWidth={2.2} />
      <Text style={styles.text}>
        You’re offline. Changes are saved on this device and will sync when you’re back online.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.ink,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: alpha.white12,
  },
  text: {
    flex: 1,
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 17,
    color: colors.white,
  },
});
