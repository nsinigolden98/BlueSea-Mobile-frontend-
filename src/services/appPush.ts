// Native Firebase Cloud Messaging bridge for BlueSea Mobile.
// Remote notifications are delivered by FCM. The WebSocket continues to
// power the in-app inbox and unread counts. No Local Notifications plugin is used.

import {
  Capacitor,
  registerPlugin,
  type PluginListenerHandle,
} from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';

export const PUSH_ENABLED_KEY = 'bluesea:push-enabled';
export const PUSH_TAP_EVENT = 'bluesea:push-tap';
export const PUSH_TOKEN_EVENT = 'bluesea:fcm-token';
export const PUSH_PREFERENCE_EVENT = 'bluesea:push-preference-changed';

const CHANNEL_ID = 'bluesea-alerts';

interface NativeNotificationSettingsPlugin {
  openAppNotificationSettings(): Promise<void>;
}

const NativeNotificationSettings = registerPlugin<NativeNotificationSettingsPlugin>(
  'NotificationSettings',
);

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
  ) return value;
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
    // Native permission still applies if browser storage is unavailable.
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

export async function openNotificationSettings(): Promise<void> {
  if (!isNativePushSupported() || Capacitor.getPlatform() !== 'android') return;
  await NativeNotificationSettings.openAppNotificationSettings();
}

export async function getPushPermissionStatus(): Promise<
  'granted' | 'denied' | 'prompt' | 'prompt-with-rationale' | 'unsupported'
> {
  if (!isNativePushSupported()) return 'unsupported';

  try {
    const permission = await PushNotifications.checkPermissions();
    return permission.receive;
  } catch (error) {
    console.error('Could not check native push permission:', error);
    return 'prompt';
  }
}

export async function requestPushPermission(): Promise<boolean> {
  if (!isNativePushSupported()) return false;

  try {
    let permission = await PushNotifications.checkPermissions();

    if (permission.receive === 'prompt' || permission.receive === 'prompt-with-rationale') {
      permission = await PushNotifications.requestPermissions();
    }

    if (permission.receive === 'granted') return true;

    // Android may stop showing the runtime dialog after the user denies it.
    // Open this app's notification settings instead of leaving the user stuck.
    if (Capacitor.getPlatform() === 'android') {
      await openNotificationSettings();
    }

    return false;
  } catch (error) {
    console.error('Native push permission request failed:', error);
    return false;
  }
}

async function ensureAndroidChannel(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return;

  try {
    await PushNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'BlueSea Alerts',
      description: 'Transaction and account alerts',
      importance: 4,
      visibility: 1,
      vibration: true,
      lights: true,
    });
  } catch (error) {
    console.error('Could not create the BlueSea FCM channel:', error);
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
  await ensureAndroidChannel();
  await PushNotifications.register();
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
}

function handlePushTap(notification: { data?: UnknownRecord }): void {
  dispatchTap(createTapDetail(notification.data));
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
  ]);

  if (activeInitializers === 0) {
    await Promise.all(handles.map((handle) => handle.remove()));
    return;
  }

  listenerHandles = handles;
}

/** Install native FCM listeners once for the app lifetime. */
export function initAppPush(): () => void {
  if (!isNativePushSupported()) return () => undefined;

  activeInitializers += 1;
  if (!listenerSetup) {
    listenerSetup = installPushListeners().catch((error: unknown) => {
      console.error('Could not initialize Firebase push listeners:', error);
      listenerSetup = null;
    });
  }

  void ensureAndroidChannel();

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
