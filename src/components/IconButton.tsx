import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { alpha, colors, radii } from '../theme';

interface IconButtonProps {
  onPress: () => void;
  accessibilityLabel: string;
  children: React.ReactNode;
  variant?: 'white' | 'dark' | 'lavender' | 'ghost';
  size?: number;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  onPress,
  accessibilityLabel,
  children,
  variant = 'white',
  size = 48,
  style,
}: IconButtonProps) {
  const bg =
    variant === 'white'
      ? colors.white
      : variant === 'dark'
        ? colors.ink
        : variant === 'lavender'
          ? colors.lavender
          : 'transparent';

  const rippleColor = variant === 'dark' ? alpha.white18 : alpha.ink10;

  return (
    <View
      style={[
        styles.wrapper,
        {
          width: size,
          height: size,
          borderRadius: radii.pill,
          backgroundColor: bg,
          elevation: variant === 'white' ? 2 : 0,
        },
        style,
      ]}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        android_ripple={{ color: rippleColor, borderless: false }}
        style={({ pressed }) => [
          styles.pressable,
          pressed && styles.pressed,
        ]}
      >
        {children}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    overflow: 'hidden',
  },
  pressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
});
