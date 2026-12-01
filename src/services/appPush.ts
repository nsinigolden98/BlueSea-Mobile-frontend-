// Firebase Cloud Messaging bridge for the native BlueSea Mobile app.
// FCM handles remote delivery while the app is backgrounded or closed.
// LocalNotifications is used only to present an FCM message received while
// the app is already open; WebSocket notifications remain a separate live
// in-app inbox/unread-count channel.

import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { LocalNotifications, type ActionPerformed } from '@capacitor/local-notifications';

export const PUSH_ENABLED_KEY = 'bluesea:push-enabled';
export const PUSH_TAP_EVENT = 'bluesea:push-tap';
export const PUSH_TOKEN_EVENT = 'bluesea:fcm-token';
export const PUSH_PREFERENCE_EVENT = 'bluesea:push-preference-changed';

const CHANNEL_ID = 'bluesea-alerts';

export interface PushTapDetail {
  notificationId?: number;
  route: string;
  type?: string;
}

let currentFcmToken: string | null = null;
let activeInitializers = 0;
let listenerSetup: Promise<void> | null = null;
let listenerHandles: PluginListenerHandle[] = [];

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getNotificationData(value: unknown): UnknownRecord {
  return isRecord(value) ? value : {};
}

function getNotificationId(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return undefined;
}

function getSafeRoute(value: unknown): string {
  if (
    typeof value === 'string' &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !value.includes('\\')
  ) {
    return value;
  }
  return '/notifications';
}

function createTapDetail(dataValue: unknown): PushTapDetail {
  const data = getNotificationData(dataValue);
  const notificationId = getNotificationId(
    data.notification_id ?? data.notificationId ?? data.id,
  );
  const type = data.notification_type ?? data.type;

  return {
    notificationId,
    route: getSafeRoute(data.route),
    ...(typeof type === 'string' ? { type } : {}),
  };
}

function dispatchTap(detail: PushTapDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<PushTapDetail>(PUSH_TAP_EVENT, { detail }));
}

function dispatchToken(token: string): void {
  currentFcmToken = token;
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<string>(PUSH_TOKEN_EVENT, { detail: token }));
}

export function isNativePushSupported(): boolean {
  return Capacitor.isNativePlatform();
}

export function isPushEnabled(): boolean {
  try {
    return localStorage.getItem(PUSH_ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setPushEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(PUSH_ENABLED_KEY, String(enabled));
  } catch {
    // The native permission still applies if browser storage is unavailable.
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<boolean>(PUSH_PREFERENCE_EVENT, { detail: enabled }),
    );
  }
}

export function getRegisteredPushToken(): string | null {
  return currentFcmToken;
}

export async function getPushPermissionStatus(): Promise<
  'granted' | 'denied' | 'prompt' | 'prompt-with-rationale' | 'unsupported'
> {
  if (!isNativePushSupported()) return 'unsupported';

  try {
    const [pushPermission, displayPermission] = await Promise.all([
      PushNotifications.checkPermissions(),
      LocalNotifications.checkPermissions(),
    ]);

    const pushState = String(pushPermission.receive);
    const displayState = String(displayPermission.display);

    if (pushState === 'denied' || displayState === 'denied') return 'denied';
    if (pushState === 'prompt-with-rationale' || displayState === 'prompt-with-rationale') {
      return 'prompt-with-rationale';
    }
    if (pushState === 'prompt' || displayState === 'prompt') return 'prompt';

    return pushState === 'granted' && displayState === 'granted'
      ? 'granted'
      : 'prompt';
  } catch (error) {
    console.error('Could not check native push permission:', error);
    return 'prompt';
  }
}

export async function requestPushPermission(): Promise<boolean> {
  if (!isNativePushSupported()) return false;

  try {
    let pushPermission = await PushNotifications.checkPermissions();
    if (pushPermission.receive === 'prompt' || pushPermission.receive === 'prompt-with-rationale') {
      pushPermission = await PushNotifications.requestPermissions();
    }
    if (pushPermission.receive !== 'granted') return false;

    let displayPermission = await LocalNotifications.checkPermissions();
    const displayState = String(displayPermission.display);
    if (displayState === 'prompt' || displayState === 'prompt-with-rationale') {
      displayPermission = await LocalNotifications.requestPermissions();
    }

    return String(displayPermission.display) === 'granted';
  } catch (error) {
    console.error('Native push permission request failed:', error);
    return false;
  }
}

export async function registerForPushNotifications(): Promise<void> {
  if (!isNativePushSupported() || !isPushEnabled()) return;

  const permission = await PushNotifications.checkPermissions();
  if (permission.receive !== 'granted') {
    console.warn('FCM registration skipped because notification permission is not granted.');
    return;
  }

  if (listenerSetup) await listenerSetup;
  await PushNotifications.register();
}

async function ensureForegroundChannel(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return;

  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'BlueSea Alerts',
      description: 'Transaction and account alerts',
      importance: 5,
      vibration: true,
      lights: true,
    });
  } catch (error) {
    console.error('Could not create the BlueSea notification channel:', error);
  }
}

function getForegroundNotificationId(): number {
  return Math.max(1, Date.now() % 2_147_483_647);
}

async function showForegroundNotification(
  titleValue: unknown,
  bodyValue: unknown,
  dataValue: unknown,
): Promise<void> {
  const title = typeof titleValue === 'string' && titleValue.trim()
    ? titleValue
    : 'BlueSea Mobile';
  const body = typeof bodyValue === 'string' ? bodyValue : '';
  if (!body && title === 'BlueSea Mobile') return;

  const data = getNotificationData(dataValue);
  const tapDetail = createTapDetail(data);

  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: getForegroundNotificationId(),
          title,
          body,
          channelId: CHANNEL_ID,
          schedule: { at: new Date(Date.now() + 200) },
          extra: tapDetail,
        },
      ],
    });
  } catch (error) {
    console.error('Could not display the foreground FCM notification:', error);
  }
}

function handleForegroundPush(notification: {
  title?: string;
  body?: string;
  data?: UnknownRecord;
}): void {
  if (!isPushEnabled()) return;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('bluesea:remote-notification', { detail: notification }),
    );
  }

  void showForegroundNotification(
    notification.title,
    notification.body,
    notification.data,
  );
}

function handlePushTap(notification: { data?: UnknownRecord }): void {
  dispatchTap(createTapDetail(notification.data));
}

function handleLocalNotificationTap(action: ActionPerformed): void {
  dispatchTap(createTapDetail(action.notification.extra));
}

async function installPushListeners(): Promise<void> {
  const handles = await Promise.all([
    PushNotifications.addListener('registration', (token) => {
      if (typeof token.value === 'string' && token.value.trim()) {
        dispatchToken(token.value);
      }
    }),
    PushNotifications.addListener('registrationError', (error) => {
      console.error('Firebase Cloud Messaging registration failed:', error.error);
    }),
    PushNotifications.addListener('pushNotificationReceived', (notification) => {
      handleForegroundPush(notification);
    }),
    PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      handlePushTap(action.notification);
    }),
    LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
      handleLocalNotificationTap(action);
    }),
  ]);

  if (activeInitializers === 0) {
    await Promise.all(handles.map((handle) => handle.remove()));
    return;
  }

  listenerHandles = handles;
}

/**
 * Install native FCM listeners once for the app lifetime.
 * The reference count keeps React StrictMode setup/cleanup safe in development.
 */
export function initAppPush(): () => void {
  if (!isNativePushSupported()) return () => undefined;

  activeInitializers += 1;
  if (!listenerSetup) {
    listenerSetup = installPushListeners().catch((error: unknown) => {
      console.error('Could not initialize Firebase push listeners:', error);
      listenerSetup = null;
    });
  }

  void ensureForegroundChannel();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeInitializers = Math.max(0, activeInitializers - 1);

    if (activeInitializers === 0 && listenerSetup) {
      const pendingSetup = listenerSetup;
      void pendingSetup.then(async () => {
        if (activeInitializers !== 0) return;
        const handles = listenerHandles;
        listenerHandles = [];
        await Promise.all(handles.map((handle) => handle.remove()));
        listenerSetup = null;
      });
    }
  };
}
