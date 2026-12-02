import { useEffect, useMemo, useState } from 'react';

import { useCampus } from './CampusContext';
import { useSettings } from './SettingsContext';
import { buildNotices, type ReminderNotice } from '../services/reminders';

/** 还没到点的提醒：交给系统通知排队 */
export function useReminderNotices(): ReminderNotice[] {
  const campus = useCampus();
  const { reminders, periodArea } = useSettings();

  return useMemo(
    () => buildNotices(campus.data, reminders, periodArea),
    [campus.data, reminders, periodArea]
  );
}

/**
 * 消息通知的未读 / 历史。
 *
 * **只认真正排进系统通知队列的提醒**（`noticeLog`）—— 没排过的提醒不可能真的
 * 弹出来，所以不应该出现在这里。通知时间已经过去的就是「收到过」，
 * 比 `noticesReadAt` 新的算未读；打开弹层关闭时会把 `noticesReadAt` 推到当前时刻。
 */
export function useNoticeInbox() {
  const { noticeLog, noticesReadAt } = useSettings();
  // 当前时刻交给定时器维护：渲染期间不能直接调 Date.now()
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  return useMemo(() => {
    const history = noticeLog.filter((notice) => notice.at <= now).sort((a, b) => b.at - a.at);
    const unread = history.filter((notice) => notice.at > noticesReadAt);
    const unreadIds = new Set(unread.map((notice) => notice.id));
    return {
      history,
      unread,
      read: history.filter((notice) => !unreadIds.has(notice.id)),
      unreadCount: unread.length,
    };
  }, [noticeLog, noticesReadAt, now]);
}
