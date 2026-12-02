import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * 本地存储层。
 * - 账号、密码等敏感信息：原生端走 SecureStore（Keychain / Keystore 加密），Web 端降级到 localStorage。
 * - 开关、缓存、同步时间等普通数据：AsyncStorage。
 */
const KEYS = {
  account: 'chutool:account',
  password: 'chutool:password',
  remember: 'chutool:remember',
  autoSync: 'chutool:autoSync',
  nextSyncAt: 'chutool:nextSyncAt',
  lastSyncAt: 'chutool:lastSyncAt',
  periodArea: 'chutool:periodArea',
  theme: 'chutool:theme',
  /** 提醒设置（课前 / 考前 / 前一天晚上）；换了默认值就换 key，让老数据自动失效 */
  reminders: 'chutool:reminders.v2',
  /** 已经排进系统通知队列的提醒（= 会真的发出），消息通知的历史只看它 */
  noticeLog: 'chutool:noticeLog',
  noticeReadAt: 'chutool:noticeReadAt',
  data: 'chutool:campus-data',
} as const;

async function secureAvailable() {
  if (Platform.OS === 'web') return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

async function setSecret(key: string, value: string | null) {
  if (!value) {
    if (await secureAvailable()) {
      await SecureStore.deleteItemAsync(key);
    } else {
      await AsyncStorage.removeItem(key);
    }
    return;
  }
  if (await secureAvailable()) {
    await SecureStore.setItemAsync(key, value);
  } else {
    await AsyncStorage.setItem(key, value);
  }
}

async function getSecret(key: string) {
  if (await secureAvailable()) {
    return SecureStore.getItemAsync(key);
  }
  return AsyncStorage.getItem(key);
}

export const storage = {
  keys: KEYS,

  async getAccount() {
    return AsyncStorage.getItem(KEYS.account);
  },
  async setAccount(value: string | null) {
    if (value) await AsyncStorage.setItem(KEYS.account, value);
    else await AsyncStorage.removeItem(KEYS.account);
  },

  getPassword: () => getSecret(KEYS.password),
  setPassword: (value: string | null) => setSecret(KEYS.password, value),

  async getFlag(key: 'remember' | 'autoSync', fallback = false) {
    const raw = await AsyncStorage.getItem(KEYS[key]);
    if (raw === null) return fallback;
    return raw === '1';
  },
  async setFlag(key: 'remember' | 'autoSync', value: boolean) {
    await AsyncStorage.setItem(KEYS[key], value ? '1' : '0');
  },

  async getTimestamp(key: 'nextSyncAt' | 'lastSyncAt') {
    const raw = await AsyncStorage.getItem(KEYS[key]);
    const value = raw ? Number(raw) : NaN;
    return Number.isFinite(value) ? value : null;
  },
  async setTimestamp(key: 'nextSyncAt' | 'lastSyncAt', value: number | null) {
    if (value === null) await AsyncStorage.removeItem(KEYS[key]);
    else await AsyncStorage.setItem(KEYS[key], String(value));
  },

  async getCache<T>(): Promise<T | null> {
    const raw = await AsyncStorage.getItem(KEYS.data);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },
  async setCache(value: unknown | null) {
    if (value === null) await AsyncStorage.removeItem(KEYS.data);
    else await AsyncStorage.setItem(KEYS.data, JSON.stringify(value));
  },

  /** 作息校区：north / south；没设置过返回 null */
  async getPeriodArea() {
    return AsyncStorage.getItem(KEYS.periodArea);
  },
  async setPeriodArea(value: string | null) {
    if (value) await AsyncStorage.setItem(KEYS.periodArea, value);
    else await AsyncStorage.removeItem(KEYS.periodArea);
  },

  /** 外观：system / light / dark；没设置过返回 null */
  async getTheme() {
    return AsyncStorage.getItem(KEYS.theme);
  },
  async setTheme(value: string | null) {
    if (value) await AsyncStorage.setItem(KEYS.theme, value);
    else await AsyncStorage.removeItem(KEYS.theme);
  },

  /** 提醒设置（课前 / 考前 / 前一天晚上） */
  async getReminders(): Promise<Record<string, unknown> | null> {
    const raw = await AsyncStorage.getItem(KEYS.reminders);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  },
  async setReminders(value: unknown | null) {
    if (value === null) await AsyncStorage.removeItem(KEYS.reminders);
    else await AsyncStorage.setItem(KEYS.reminders, JSON.stringify(value));
  },

  /** 消息通知已读到哪个时间点（Unix 毫秒）：比它新的通知就是未读 */
  async getNoticeReadAt() {
    const raw = await AsyncStorage.getItem(KEYS.noticeReadAt);
    const value = raw ? Number(raw) : 0;
    return Number.isFinite(value) ? value : 0;
  },
  async setNoticeReadAt(value: number) {
    await AsyncStorage.setItem(KEYS.noticeReadAt, String(value));
  },

  /**
   * 已经排进系统通知队列的提醒。
   * 只有「排过」的才可能在那个时间真的弹出来，消息通知的历史只认这一份。
   */
  async getNoticeLog(): Promise<Record<string, unknown>[] | null> {
    const raw = await AsyncStorage.getItem(KEYS.noticeLog);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : null;
    } catch {
      return null;
    }
  },
  async setNoticeLog(value: unknown[] | null) {
    if (value === null) await AsyncStorage.removeItem(KEYS.noticeLog);
    else await AsyncStorage.setItem(KEYS.noticeLog, JSON.stringify(value));
  },

  async clearAll() {
    await setSecret(KEYS.password, null);
    await AsyncStorage.multiRemove([
      KEYS.account,
      KEYS.remember,
      KEYS.autoSync,
      KEYS.nextSyncAt,
      KEYS.lastSyncAt,
      KEYS.data,
      // 通知历史属于缓存，一起清掉；提醒的偏好设置保留
      KEYS.noticeLog,
      KEYS.noticeReadAt,
    ]);
  },
};
