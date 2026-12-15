import * as Haptics from 'expo-haptics';
import { Calendar, Home, ListChecks } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { alpha, colors, radii, spacing } from '../theme';

interface TabBarRoute {
  key: string;
  name: string;
}

export interface BottomNavProps {
  state: {
    index: number;
    routes: TabBarRoute[];
  };
  emitter: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
  };
  navigateToTab: (routeKey: string) => void;
}

const ROUTE_META: Record<
  string,
  { label: string; icon: typeof Home }
> = {
  index: { label: 'Home', icon: Home },
  overview: { label: 'Month Overview', icon: Calendar },
  items: { label: 'Budget Items', icon: ListChecks },
};

export function BottomNav({ state, emitter, navigateToTab }: BottomNavProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.outer,
        { paddingBottom: Math.max(insets.bottom, spacing.md) },
      ]}
    >
      <View style={styles.pill} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const meta = ROUTE_META[route.name] ?? { label: route.name, icon: Home };
          const Icon = meta.icon;

          const onPress = () => {
            Haptics.selectionAsync().catch(() => {});
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          return (
            <View
              key={route.key}
              style={[styles.tabWrap, isFocused && styles.tabWrapActive]}
            >
              <Pressable
                onPress={onPress}
                accessibilityRole="tab"
                accessibilityState={{ selected: isFocused }}
                accessibilityLabel={meta.label}
                android_ripple={{
                  color: isFocused ? alpha.ink10 : alpha.white18,
                  borderless: false,
                }}
                style={({ pressed }) => [
                  styles.tabPressable,
                  pressed && styles.pressed,
                ]}
              >
                <Icon
                  size={22}
                  color={isFocused ? colors.ink : alpha.white65}
                  strokeWidth={isFocused ? 2.3 : 2}
                />
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.ink,
    borderRadius: radii.pill,
    padding: 6,
    gap: 8,
    elevation: 10,
  },
  tabWrap: {
    width: 54,
    height: 54,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  tabWrapActive: {
    backgroundColor: colors.white,
  },
  tabPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
});
