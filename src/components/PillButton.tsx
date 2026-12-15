import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { alpha, colors, fontFamily, radii, spacing } from '../theme';

interface PillButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'lime' | 'lavender' | 'ink' | 'white' | 'danger' | 'outline';
  icon?: React.ReactNode;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function PillButton({
  label,
  onPress,
  variant = 'lime',
  icon,
  disabled = false,
  loading = false,
  style,
  accessibilityLabel,
}: PillButtonProps) {
  const isDisabled = disabled || loading;

  const bg =
    variant === 'lime'
      ? colors.lime
      : variant === 'lavender'
        ? colors.lavender
        : variant === 'ink'
          ? colors.ink
          : variant === 'danger'
            ? colors.danger
            : variant === 'outline'
              ? 'transparent'
              : colors.white;

  const textColor =
    variant === 'ink' || variant === 'danger' ? colors.white : colors.ink;

  const rippleColor =
    variant === 'ink' || variant === 'danger' ? alpha.white18 : alpha.ink10;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: bg },
        variant === 'white' && styles.whiteElevation,
        variant === 'outline' && styles.outlineBorder,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      <Pressable
        onPress={onPress}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        android_ripple={{ color: rippleColor }}
        style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={textColor} />
        ) : icon ? (
          <View style={styles.iconWrap}>{icon}</View>
        ) : null}
        <Text style={[styles.label, { color: textColor }]} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: radii.pill,
    overflow: 'hidden',
    minHeight: 58,
  },
  whiteElevation: {
    elevation: 2,
  },
  outlineBorder: {
    borderWidth: 1.5,
    borderColor: alpha.ink24,
  },
  disabled: {
    opacity: 0.45,
  },
  pressable: {
    flex: 1,
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  pressed: {
    opacity: 0.85,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: fontFamily.semibold,
    fontSize: 16,
    letterSpacing: -0.2,
  },
});
