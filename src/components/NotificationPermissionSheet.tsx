import { BellRing, X } from 'lucide-react-native';
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/IconButton';
import { PillButton } from '@/components/PillButton';
import { useAuth } from '@/contexts/AuthContext';
import { getServiceContainer } from '@/services';
import { useSessionStateStore } from '@/store/sessionStateStore';
import { alpha, colors, fontFamily, radii, spacing } from '@/theme';

/**
 * Short pre-permission explainer sheet displayed once right after the user
 * saves their first monthly budget. Never shown on first app launch.
 */
export function NotificationPermissionSheet() {
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const visible = useSessionStateStore((s) => s.pendingNotificationPrompt);
  const setPending = useSessionStateStore((s) => s.setPendingNotificationPrompt);
  const [requesting, setRequesting] = useState(false);

  if (!visible || !user) return null;

  const dismiss = async () => {
    setPending(false);
    const { localStore } = getServiceContainer();
    await localStore.setNotificationPrompted(user.uid, true).catch(() => {});
  };

  const handleEnable = async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      const { notificationScheduler, localStore, services } =
        getServiceContainer();
      await localStore.setNotificationPrompted(user.uid, true).catch(() => {});
      const status = await notificationScheduler.requestPermission();
      setPending(false);
      if (status === 'granted') {
        const enabled = profile?.monthEndNotificationsEnabled ?? true;
        await services.notification
          .syncCurrentMonthSchedule(user.uid, { enabled })
          .catch(() => {});
      }
    } finally {
      setRequesting(false);
    }
  };

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={() => {
        if (!requesting) void dismiss();
      }}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={styles.dismissArea}
          onPress={() => {
            if (!requesting) void dismiss();
          }}
          accessibilityLabel="Dismiss notification prompt"
        />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.xl) },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <View style={styles.iconCircle}>
              <BellRing size={24} color={colors.ink} strokeWidth={2.2} />
            </View>
            <IconButton
              variant="ghost"
              size={48}
              accessibilityLabel="Close"
              onPress={() => {
                if (!requesting) void dismiss();
              }}
            >
              <X size={20} color={colors.ink} />
            </IconButton>
          </View>

          <Text style={styles.title}>
            Get a month-end summary of how you did against your budget
          </Text>
          <Text style={styles.body}>
            On the 1st of each month at 9:00 AM, Sika will send a gentle local
            recap celebrating your progress or cheering you on for the new month.
          </Text>

          <View style={styles.actions}>
            <PillButton
              label="Enable notifications"
              variant="lime"
              loading={requesting}
              disabled={requesting}
              onPress={handleEnable}
            />
            <PillButton
              label="Not now"
              variant="outline"
              disabled={requesting}
              onPress={() => {
                void dismiss();
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: alpha.ink55,
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radii.pill,
    backgroundColor: alpha.ink16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.4,
    color: colors.ink,
  },
  body: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
});
