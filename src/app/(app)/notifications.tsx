import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Trash2,
  Trophy,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyStateCard } from '@/components/EmptyStateCard';
import { ErrorCard } from '@/components/ErrorCard';
import { IconButton } from '@/components/IconButton';
import { OfflineBanner } from '@/components/OfflineBanner';
import { NotificationsSkeleton } from '@/components/Skeletons';
import { useToast } from '@/components/Toast';
import { useNotifications } from '@/hooks';
import { formatShortDate } from '@/lib/months';
import type { AppNotification } from '@/models';
import { alpha, colors, fontFamily, radii, spacing } from '@/theme';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function formatRelativeTime(date: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 60_000) return 'Just now';
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatShortDate(date);
}

interface NotificationSection {
  title: string;
  data: AppNotification[];
}

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { highlight } = useLocalSearchParams<{ highlight?: string }>();
  const {
    notifications,
    unreadCount,
    loading,
    error,
    retry,
    markRead,
    markAllRead,
    remove,
  } = useNotifications();

  const [dismissedHighlight, setDismissedHighlight] = useState<string | null>(
    null,
  );
  const [nowMs] = useState(() => Date.now());

  const highlightedId =
    typeof highlight === 'string' &&
    highlight.length > 0 &&
    dismissedHighlight !== highlight
      ? highlight
      : null;

  useEffect(() => {
    if (typeof highlight === 'string' && highlight.length > 0) {
      const timer = setTimeout(() => {
        setDismissedHighlight(highlight);
      }, 3_000);
      return () => clearTimeout(timer);
    }
  }, [highlight]);

  const sections = useMemo<NotificationSection[]>(() => {
    const thisWeek: AppNotification[] = [];
    const earlier: AppNotification[] = [];

    for (const item of notifications) {
      if (nowMs - item.createdAt.getTime() <= SEVEN_DAYS_MS) {
        thisWeek.push(item);
      } else {
        earlier.push(item);
      }
    }

    const result: NotificationSection[] = [];
    if (thisWeek.length > 0) {
      result.push({ title: 'This week', data: thisWeek });
    }
    if (earlier.length > 0) {
      result.push({ title: 'Earlier', data: earlier });
    }
    return result;
  }, [notifications, nowMs]);

  const handlePressCard = async (item: AppNotification) => {
    if (item.readAt === null) {
      void markRead(item.id);
    }
    router.navigate({
      pathname: '/(app)/(tabs)/overview',
      params: { month: item.monthKey },
    });
  };

  const confirmDelete = (item: AppNotification) => {
    Alert.alert(
      'Delete notification?',
      'This removes the summary from your notification center.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            remove(item.id)
              .then(() => showToast('Notification deleted.'))
              .catch(() =>
                showToast({
                  message: 'Could not delete notification.',
                  tone: 'error',
                }),
              );
          },
        },
      ],
    );
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    try {
      await markAllRead();
      showToast('All notifications marked as read.');
    } catch {
      showToast({
        message: 'Could not mark notifications as read.',
        tone: 'error',
      });
    }
  };

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: Math.max(insets.top, spacing.lg) + spacing.sm },
      ]}
    >
      {/* Header */}
      <View style={styles.header}>
        <IconButton
          variant="white"
          accessibilityLabel="Back to home"
          onPress={() => router.back()}
        >
          <ArrowLeft size={20} color={colors.ink} strokeWidth={2.2} />
        </IconButton>

        <Text style={styles.headerTitle}>Notifications</Text>

        <Pressable
          onPress={handleMarkAllRead}
          disabled={unreadCount === 0}
          accessibilityRole="button"
          accessibilityLabel="Mark all as read"
          accessibilityState={{ disabled: unreadCount === 0 }}
          android_ripple={{ color: alpha.ink10 }}
          style={({ pressed }) => [
            styles.markAllBtn,
            unreadCount === 0 && styles.markAllBtnDisabled,
            pressed && unreadCount > 0 && styles.pressed,
          ]}
        >
          <Text
            style={[
              styles.markAllText,
              unreadCount === 0 && styles.markAllTextDisabled,
            ]}
          >
            Mark all read
          </Text>
        </Pressable>
      </View>

      <View style={styles.bannerWrap}>
        <OfflineBanner />
      </View>

      {loading ? (
        <View style={styles.stateWrap}>
          <NotificationsSkeleton />
        </View>
      ) : error ? (
        <View style={styles.stateWrap}>
          <ErrorCard message={error.userMessage} onRetry={retry} />
        </View>
      ) : notifications.length === 0 ? (
        <View style={styles.stateWrap}>
          <EmptyStateCard
            icon={<Bell size={28} color={colors.ink} strokeWidth={2.2} />}
            badgeColor={colors.lavender}
            title="No notifications yet"
            subtitle="We'll let you know how you did when the month ends."
          />
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.xl },
          ]}
          renderSectionHeader={({ section }) => (
            <Text style={styles.sectionHeader}>{section.title}</Text>
          )}
          renderItem={({ item }) => {
            const isWithin = item.type === 'budget_within';
            const isUnread = item.readAt === null;
            const isHighlighted = item.id === highlightedId;
            const relative = formatRelativeTime(item.createdAt);

            return (
              <View
                style={[
                  styles.cardWrap,
                  isHighlighted && styles.cardWrapHighlighted,
                ]}
              >
                <Pressable
                  onPress={() => {
                    void handlePressCard(item);
                  }}
                  onLongPress={() => confirmDelete(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title}. ${item.body}. ${relative}.${isUnread ? ' Unread.' : ''} Tap to view ${item.monthKey} overview, long press to delete.`}
                  android_ripple={{ color: alpha.ink06 }}
                  style={({ pressed }) => [
                    styles.card,
                    pressed && styles.pressed,
                  ]}
                >
                  <View
                    style={[
                      styles.iconCircle,
                      {
                        backgroundColor: isWithin ? colors.lime : colors.pink,
                      },
                    ]}
                  >
                    {isWithin ? (
                      <Trophy size={20} color={colors.ink} strokeWidth={2.2} />
                    ) : (
                      <AlertCircle
                        size={20}
                        color={colors.ink}
                        strokeWidth={2.2}
                      />
                    )}
                  </View>

                  <View style={styles.cardBody}>
                    <View style={styles.titleRow}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {isUnread ? (
                        <View
                          style={styles.unreadDot}
                          accessibilityLabel="Unread"
                        />
                      ) : null}
                    </View>

                    <Text style={styles.cardMessage} numberOfLines={3}>
                      {item.body}
                    </Text>

                    <View style={styles.metaRow}>
                      <Text style={styles.timestamp}>{relative}</Text>
                      <Pressable
                        onPress={() => confirmDelete(item)}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${item.title}`}
                        style={styles.deleteBtn}
                      >
                        <Trash2
                          size={15}
                          color={colors.muted}
                          strokeWidth={2}
                        />
                      </Pressable>
                    </View>
                  </View>
                </Pressable>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.md,
  },
  headerTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    color: colors.ink,
    letterSpacing: -0.3,
  },
  markAllBtn: {
    minHeight: 48,
    paddingHorizontal: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radii.pill,
  },
  markAllBtnDisabled: {
    opacity: 0.45,
  },
  markAllText: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.ink,
  },
  markAllTextDisabled: {
    color: colors.muted,
  },
  bannerWrap: {
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.sm,
  },
  stateWrap: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
  },
  listContent: {
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  sectionHeader: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: colors.muted,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  cardWrap: {
    borderRadius: radii.card,
    backgroundColor: colors.white,
    overflow: 'hidden',
    elevation: 2,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  cardWrapHighlighted: {
    borderColor: colors.lime,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: spacing.lg,
    gap: spacing.md,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  cardBody: {
    flex: 1,
    gap: 5,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  cardTitle: {
    flex: 1,
    fontFamily: fontFamily.bold,
    fontSize: 15,
    color: colors.ink,
    letterSpacing: -0.2,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.ink,
  },
  cardMessage: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  timestamp: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: colors.muted,
  },
  deleteBtn: {
    minWidth: 44,
    minHeight: 36,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
});
