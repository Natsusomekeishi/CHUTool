import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { DEFAULT_REMINDERS, sanitizeReminders, type ReminderNotice, type ReminderPrefs } from '../services/reminders';
import { pruneNotices } from '../services/noticeLog';
import type { PeriodArea } from '../services/periodTimes';
import { storage } from '../services/storage';

type SettingsApi = {
  hydrated: boolean;
  /** 作息校区：决定课表里每节课的起止时间 */
  periodArea: PeriodArea;
  setPeriodArea: (area: PeriodArea) => Promise<void>;
  /** 提醒设置（课前 / 考前 / 前一天晚上） */
  reminders: ReminderPrefs;
  updateReminders: (patch: Partial<ReminderPrefs>) => Promise<void>;
  /** 消息通知已读到哪个时间点；比它新的算未读 */
  noticesReadAt: number;
  markNoticesRead: () => Promise<void>;
  /** 真正排进系统通知队列的提醒（只有这些才算「收到过」） */
  noticeLog: ReminderNotice[];
  /** 重新从本地读一遍通知日志（打开消息通知前调一次） */
  refreshNotices: () => Promise<void>;
};

const SettingsContext = createContext<SettingsApi | null>(null);

/** 把本地存的日志洗成 ReminderNotice[]，并按保留策略（未读两周 / 已读一周）裁剪 */
function toNotices(log: Record<string, unknown>[] | null, readAt: number): ReminderNotice[] {
  if (!Array.isArray(log)) return [];
  const valid = log
    .map((raw) => raw as unknown as ReminderNotice)
    .filter(
      (item) =>
        Boolean(item?.id) &&
        typeof item.at === 'number' &&
        typeof item.title === 'string'
    );
  return pruneNotices(valid, readAt);
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [periodArea, setAreaState] = useState<PeriodArea>('north');
  const [reminders, setReminders] = useState<ReminderPrefs>(DEFAULT_REMINDERS);
  const [noticesReadAt, setNoticesReadAt] = useState(0);
  const [noticeLog, setNoticeLog] = useState<ReminderNotice[]>([]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const [area, saved, readAt, log] = await Promise.all([
        storage.getPeriodArea(),
        storage.getReminders(),
        storage.getNoticeReadAt(),
        storage.getNoticeLog(),
      ]);
      if (cancelled) return;
      if (area === 'north' || area === 'south') setAreaState(area);
      if (saved) setReminders(sanitizeReminders(saved));
      setNoticesReadAt(readAt);
      setNoticeLog(toNotices(log, readAt));
      setHydrated(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setPeriodArea = async (area: PeriodArea) => {
    setAreaState(area);
    await storage.setPeriodArea(area);
  };

  const updateReminders = async (patch: Partial<ReminderPrefs>) => {
    // 这里必须先把结果算出来再落盘：setReminders 的 updater 是在下一次渲染时才跑的，
    // 直接在 updater 里赋值会导致写进 AsyncStorage 的还是旧值。
    const next = sanitizeReminders({ ...reminders, ...patch });
    setReminders(next);
    await storage.setReminders(next);
  };

  /** 打开过消息通知后调用：把当前时刻之前发出的通知全部标记为已读 */
  const markNoticesRead = async () => {
    const next = Date.now();
    setNoticesReadAt(next);
    await storage.setNoticeReadAt(next);
  };

  const refreshNotices = async () => {
    const [log, readAt] = await Promise.all([
      storage.getNoticeLog(),
      storage.getNoticeReadAt(),
    ]);
    setNoticeLog(toNotices(log, readAt));
  };

  const api = useMemo<SettingsApi>(
    () => ({
      hydrated,
      periodArea,
      setPeriodArea,
      reminders,
      updateReminders,
      noticesReadAt,
      markNoticesRead,
      noticeLog,
      refreshNotices,
    }),
    // setPeriodArea / updateReminders / markNoticesRead 只依赖 state，闭包不稳定但不影响使用
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hydrated, periodArea, reminders, noticesReadAt, noticeLog]
  );

  return <SettingsContext.Provider value={api}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings 必须在 SettingsProvider 内使用');
  }
  return context;
}
