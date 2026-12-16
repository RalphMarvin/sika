import { Stack } from 'expo-router';
import React from 'react';

import { NotificationPermissionSheet } from '@/components/NotificationPermissionSheet';
import { useNotificationLifecycle } from '@/hooks';
import { colors } from '@/theme';

export default function AppLayout() {
  useNotificationLifecycle();

  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="notifications"
          options={{
            animation: 'slide_from_right',
          }}
        />
        <Stack.Screen
          name="settings"
          options={{
            animation: 'slide_from_right',
          }}
        />
        <Stack.Screen
          name="create-budget"
          options={{
            presentation: 'modal',
            animation: 'slide_from_bottom',
            contentStyle: { backgroundColor: colors.lavender },
          }}
        />
        <Stack.Screen
          name="item-form"
          options={{
            presentation: 'modal',
            animation: 'slide_from_bottom',
            contentStyle: { backgroundColor: colors.lavender },
          }}
        />
      </Stack>
      <NotificationPermissionSheet />
    </>
  );
}
