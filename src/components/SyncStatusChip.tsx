import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cloud,
  RefreshCw,
  Trash2,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSyncStatus } from '@/hooks/useSyncStatus';
import { alpha, colors, fontFamily, radii, spacing } from '@/theme';

/**
 * Compact header chip showing live pending sync count ("3 syncing…") or
 * a brief "All changes synced" confirmation after reconnecting.
 */
export function SyncStatusChip() {
  const { pendingCount, justSynced } = useSyncStatus();

  if (pendingCount > 0) {
    const label = `${pendingCount} syncing…`;
    return (
      <View
        style={styles.pendingChip}
        accessible
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${pendingCount} ${pendingCount === 1 ? 'change' : 'changes'} syncing`}
      >
        <View style={styles.cloudClockWrap}>
          <Cloud size={14} color={colors.ink} strokeWidth={2.2} />
          <Clock size={8} color={colors.ink} strokeWidth={2.8} style={styles.miniClock} />
        </View>
        <Text style={styles.pendingText}>{label}</Text>
      </View>
    );
  }

  if (justSynced) {
    return (
      <View
        style={styles.syncedChip}
        accessible
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
        accessibilityLabel="All changes synced"
      >
        <CheckCircle2 size={14} color={colors.ink} strokeWidth={2.4} />
        <Text style={styles.syncedText}>All changes synced</Text>
      </View>
    );
  }

  return null;
}

/**
 * Non-blocking banner surfaced when one or more outbox operations failed
 * permanently (e.g. permission-denied or validation error), giving the user
 * explicit Retry and Discard controls so data is never silently dropped.
 */
export function FailedSyncBanner() {
  const { failedCount, failedOps, retryAllFailed, discardFailedOp } =
    useSyncStatus();

  if (failedCount === 0) return null;

  const title =
    failedCount === 1
      ? '1 change couldn’t be saved'
      : `${failedCount} changes couldn’t be saved`;

  const handleDiscardAll = async () => {
    for (const op of failedOps) {
      await discardFailedOp(op.opId);
    }
  };

  return (
    <View
      style={styles.failedBanner}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.failedTopRow}>
        <AlertTriangle size={18} color={colors.danger} strokeWidth={2.2} />
        <View style={styles.failedCopy}>
          <Text style={styles.failedTitle}>{title}</Text>
          {failedOps[0]?.lastError ? (
            <Text style={styles.failedSub} numberOfLines={2}>
              {failedOps[0].lastError}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.failedActions}>
        <Pressable
          onPress={() => {
            void retryAllFailed();
          }}
          accessibilityRole="button"
          accessibilityLabel="Retry failed changes"
          android_ripple={{ color: alpha.ink10 }}
          style={({ pressed }) => [
            styles.failedBtn,
            styles.retryBtn,
            pressed && styles.pressed,
          ]}
        >
          <RefreshCw size={14} color={colors.white} strokeWidth={2.3} />
          <Text style={styles.retryBtnText}>Retry</Text>
        </Pressable>

        <Pressable
          onPress={() => {
            void handleDiscardAll();
          }}
          accessibilityRole="button"
          accessibilityLabel="Discard failed changes"
          android_ripple={{ color: alpha.danger18 }}
          style={({ pressed }) => [
            styles.failedBtn,
            styles.discardBtn,
            pressed && styles.pressed,
          ]}
        >
          <Trash2 size={14} color={colors.danger} strokeWidth={2.3} />
          <Text style={styles.discardBtnText}>Discard</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pendingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.white,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    elevation: 1,
  },
  cloudClockWrap: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniClock: {
    position: 'absolute',
    right: -1,
    bottom: 0,
    backgroundColor: colors.white,
    borderRadius: 6,
  },
  pendingText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    color: colors.ink,
  },
  syncedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.lime,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    elevation: 1,
  },
  syncedText: {
    fontFamily: fontFamily.bold,
    fontSize: 12,
    color: colors.ink,
  },
  failedBanner: {
    backgroundColor: alpha.danger18,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  failedTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  failedCopy: {
    flex: 1,
    gap: 2,
  },
  failedTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 13,
    color: colors.danger,
  },
  failedSub: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: colors.ink,
    lineHeight: 16,
  },
  failedActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  failedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
  },
  retryBtn: {
    backgroundColor: colors.ink,
  },
  retryBtnText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    color: colors.white,
  },
  discardBtn: {
    backgroundColor: colors.white,
  },
  discardBtnText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    color: colors.danger,
  },
  pressed: {
    opacity: 0.75,
  },
});
