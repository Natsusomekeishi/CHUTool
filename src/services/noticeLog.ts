import type { ReminderNotice } from './reminders';

/** 通知日志最多留这么多条，防止异常情况下无限增长 */
export const MAX_NOTICE_LOG = 200;

/** 已读的通知保留 7 天 */
const KEEP_READ_DAYS = 7;
/** 未读的通知保留 14 天（没读过的不会按天清掉） */
const KEEP_UNREAD_DAYS = 14;

const DAY = 24 * 60 * 60 * 1000;

/**
 * 通知日志的保留策略：**没读过的都留着**（超过两周才清），已读的过一周就清。
 * 时间都按通知本身的触发时间算，按时间升序返回并限制总条数。
 */
export function pruneNotices(
  list: ReminderNotice[],
  readAt: number,
  now = Date.now()
): ReminderNotice[] {
  const readCutoff = now - KEEP_READ_DAYS * DAY;
  const unreadCutoff = now - KEEP_UNREAD_DAYS * DAY;

  // 同一个 id 只留最新的一份
  const map = new Map<string, ReminderNotice>();
  for (const notice of list) {
    if (!notice?.id || typeof notice.at !== 'number') continue;
    map.set(notice.id, notice);
  }

  return Array.from(map.values())
    .filter((notice) => notice.at >= (notice.at <= readAt ? readCutoff : unreadCutoff))
    .sort((a, b) => a.at - b.at)
    .slice(-MAX_NOTICE_LOG);
}
