import * as Haptics from 'expo-haptics';
import { Delete } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { alpha, colors, fontFamily, radii, spacing } from '../theme';

interface KeypadProps {
  onKeyPress: (key: string) => void;
  compact?: boolean;
}

const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'backspace'],
] as const;

export function Keypad({ onKeyPress, compact = false }: KeypadProps) {
  const handlePress = (key: string) => {
    Haptics.selectionAsync().catch(() => {});
    onKeyPress(key);
  };

  return (
    <View style={[styles.grid, compact && styles.gridCompact]}>
      {ROWS.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((key) => {
            const isBackspace = key === 'backspace';
            return (
              <View
                key={key}
                style={[styles.keyWrap, compact && styles.keyWrapCompact]}
              >
                <Pressable
                  onPress={() => handlePress(key)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isBackspace ? 'Backspace' : key === '.' ? 'Decimal point' : `Digit ${key}`
                  }
                  android_ripple={{ color: alpha.ink10, borderless: false }}
                  style={({ pressed }) => [
                    styles.keyPressable,
                    pressed && styles.keyPressed,
                  ]}
                >
                  {isBackspace ? (
                    <Delete size={24} color={colors.ink} strokeWidth={2} />
                  ) : (
                    <Text style={[styles.keyText, compact && styles.keyTextCompact]}>
                      {key}
                    </Text>
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function BlinkingCursor({ height = 42 }: { height?: number }) {
  const opacity = useSharedValue(1);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 480 }),
        withTiming(1, { duration: 480 }),
      ),
      -1,
      false,
    );
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return <Animated.View style={[styles.cursor, { height }, animatedStyle]} />;
}

const styles = StyleSheet.create({
  grid: {
    gap: spacing.sm,
  },
  gridCompact: {
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  keyWrap: {
    flex: 1,
    height: 58,
    borderRadius: radii.md,
    overflow: 'hidden',
  },
  keyWrapCompact: {
    height: 48,
  },
  keyPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPressed: {
    backgroundColor: alpha.ink06,
  },
  keyText: {
    fontFamily: fontFamily.semibold,
    fontSize: 26,
    color: colors.ink,
  },
  keyTextCompact: {
    fontSize: 22,
  },
  cursor: {
    width: 3,
    borderRadius: 2,
    backgroundColor: colors.ink,
    marginLeft: 3,
  },
});
