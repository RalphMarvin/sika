import {
  addNotificationReceivedListener,
  addNotificationResponseReceivedListener,
  AndroidImportance,
  cancelAllScheduledNotificationsAsync,
  cancelScheduledNotificationAsync,
  clearLastNotificationResponse,
  getLastNotificationResponse,
  getPermissionsAsync,
  IosAuthorizationStatus,
  PermissionStatus,
  requestPermissionsAsync,
  SchedulableTriggerInputTypes,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
  useLastNotificationResponse,
  type NotificationPermissionsStatus,
  type NotificationResponse,
  type NotificationTriggerInput,
} from 'expo-notifications';
import { Platform } from 'react-native';

export const BUDGET_RESULTS_CHANNEL_ID = 'budget-results';

export type NotificationPermissionStatus = 'granted' | 'denied' | 'undetermined';

export interface NotificationPayloadData {
  type?: string;
  notificationId?: string;
  monthKey?: string;
  url?: string;
  [key: string]: unknown;
}

export interface ScheduleNotificationInput {
  /** Deterministic identifier, e.g. `budget-result-YYYY-MM`. */
  identifier: string;
  title: string;
  body: string;
  data?: NotificationPayloadData;
  /** Exact local date trigger (used for 09:00 on the 1st of next month). */
  triggerDate?: Date;
  /** Relative delay in seconds (used for dev-only test notifications). */
  delaySeconds?: number;
}

export interface ReceivedNotificationEvent {
  identifier: string;
  title: string | null;
  body: string | null;
  data: NotificationPayloadData;
}

export interface NotificationResponseEvent {
  identifier: string;
  data: NotificationPayloadData;
}

export interface NotificationScheduler {
  configure(): Promise<void>;
  schedule(input: ScheduleNotificationInput): Promise<string>;
  cancel(identifier: string): Promise<void>;
  cancelAll(): Promise<void>;
  requestPermission(): Promise<NotificationPermissionStatus>;
  getPermissionStatus(): Promise<NotificationPermissionStatus>;
  addReceivedListener(
    cb: (event: ReceivedNotificationEvent) => void,
  ): () => void;
  addResponseListener(
    cb: (event: NotificationResponseEvent) => void,
  ): () => void;
  getLastResponse(): NotificationResponseEvent | null;
  clearLastResponse(): void;
}

function mapPermissionStatus(
  settings: NotificationPermissionsStatus,
): NotificationPermissionStatus {
  if (Platform.OS === 'ios' && settings.ios) {
    const iosStatus = settings.ios.status;
    if (
      iosStatus === IosAuthorizationStatus.AUTHORIZED ||
      iosStatus === IosAuthorizationStatus.PROVISIONAL ||
      iosStatus === IosAuthorizationStatus.EPHEMERAL
    ) {
      return 'granted';
    }
    if (iosStatus === IosAuthorizationStatus.DENIED) {
      return 'denied';
    }
    return 'undetermined';
  }

  if (settings.status === PermissionStatus.GRANTED) {
    return 'granted';
  }
  if (settings.status === PermissionStatus.DENIED) {
    return 'denied';
  }
  return 'undetermined';
}

function extractData(raw: unknown): NotificationPayloadData {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as NotificationPayloadData;
  }
  return {};
}

function mapResponse(
  response: NotificationResponse | null | undefined,
): NotificationResponseEvent | null {
  if (!response) return null;
  return {
    identifier: response.notification.request.identifier,
    data: extractData(response.notification.request.content.data),
  };
}

/**
 * React hook wrapping `useLastNotificationResponse()` so screens
 * and lifecycle hooks never import `expo-notifications` directly.
 */
export function useLastNotificationResponseEvent(): NotificationResponseEvent | null {
  const response = useLastNotificationResponse();
  return mapResponse(response);
}

/**
 * Concrete Expo Notifications implementation.
 * This is the ONLY file in Sika that imports `expo-notifications`.
 */
export class ExpoNotificationScheduler implements NotificationScheduler {
  private configured = false;

  async configure(): Promise<void> {
    if (this.configured) return;
    this.configured = true;

    setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });

    await this.ensureAndroidChannel();
  }

  private async ensureAndroidChannel(): Promise<void> {
    if (Platform.OS !== 'android') return;
    await setNotificationChannelAsync(BUDGET_RESULTS_CHANNEL_ID, {
      name: 'Month-end budget results',
      description: 'Monthly summary showing whether you stayed within budget.',
      importance: AndroidImportance.DEFAULT,
      lightColor: '#D9F76B',
    });
  }

  async schedule(input: ScheduleNotificationInput): Promise<string> {
    await this.configure();

    const trigger: NotificationTriggerInput =
      input.triggerDate !== undefined
        ? {
            type: SchedulableTriggerInputTypes.DATE,
            date: input.triggerDate,
            channelId: BUDGET_RESULTS_CHANNEL_ID,
          }
        : input.delaySeconds !== undefined
          ? {
              type: SchedulableTriggerInputTypes.TIME_INTERVAL,
              seconds: Math.max(1, Math.round(input.delaySeconds)),
              channelId: BUDGET_RESULTS_CHANNEL_ID,
            }
          : null;

    return scheduleNotificationAsync({
      identifier: input.identifier,
      content: {
        title: input.title,
        body: input.body,
        data: input.data ?? {},
      },
      trigger,
    });
  }

  async cancel(identifier: string): Promise<void> {
    await cancelScheduledNotificationAsync(identifier);
  }

  async cancelAll(): Promise<void> {
    await cancelAllScheduledNotificationsAsync();
  }

  async getPermissionStatus(): Promise<NotificationPermissionStatus> {
    if (Platform.OS === 'web') return 'denied';
    const settings = await getPermissionsAsync();
    return mapPermissionStatus(settings);
  }

  async requestPermission(): Promise<NotificationPermissionStatus> {
    if (Platform.OS === 'web') return 'denied';
    // Android 13+ requires at least one notification channel before the runtime
    // POST_NOTIFICATIONS permission dialog will appear.
    await this.ensureAndroidChannel();
    const settings = await requestPermissionsAsync();
    return mapPermissionStatus(settings);
  }

  addReceivedListener(
    cb: (event: ReceivedNotificationEvent) => void,
  ): () => void {
    const sub = addNotificationReceivedListener((notification) => {
      cb({
        identifier: notification.request.identifier,
        title: notification.request.content.title,
        body: notification.request.content.body,
        data: extractData(notification.request.content.data),
      });
    });
    return () => sub.remove();
  }

  addResponseListener(
    cb: (event: NotificationResponseEvent) => void,
  ): () => void {
    const sub = addNotificationResponseReceivedListener((response) => {
      const mapped = mapResponse(response);
      if (mapped) {
        cb(mapped);
      }
    });
    return () => sub.remove();
  }

  getLastResponse(): NotificationResponseEvent | null {
    return mapResponse(getLastNotificationResponse());
  }

  clearLastResponse(): void {
    clearLastNotificationResponse();
  }
}
