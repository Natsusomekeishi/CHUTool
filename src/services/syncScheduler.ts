/**
 * 自动同步调度。
 *
 * 规则：**每个半天（上午 / 下午）首次打开 App 时**跑一次同步。
 * - 上午 = 00:00–11:59，下午 = 12:00–23:59；
 * - 上一次同步落在当前这个半天 → 跳过；
 * - 上次同步更早（或从没同步过但有缓存） → 打开 App 就补一次；
 * - 会话失效会让用户重新登录一次，并推一条本地通知。
 *
 * 之所以不做「凌晨定时」，是因为真正的后台唤醒（expo-background-task）无法驱动
 * WebView 去带 Cookie 抓页面；「打开 App 时补一次」是这套登录方式下唯一可靠的做法。
 */

const DAY = 24 * 60 * 60 * 1000;

/** 时间戳所在的半天标识，例如 `2026-10-28-AM` / `2026-10-28-PM` */
export function halfDaySlot(timestamp: number): string {
  const date = new Date(timestamp);
  const half = date.getHours() < 12 ? 'AM' : 'PM';
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}-${half}`;
}

/** 两个时间戳是否落在同一个半天 */
export function isSameHalfDay(a: number, b: number): boolean {
  return halfDaySlot(a) === halfDaySlot(b);
}

function pad(value: number) {
  return value < 10 ? `0${value}` : String(value);
}

/** 「今天 13:20」/「10月27日 22:41」 */
export function formatSyncTime(timestamp: number | null): string {
  if (!timestamp) return '未安排';

  const target = new Date(timestamp);
  const now = new Date();
  const time = `${pad(target.getHours())}:${pad(target.getMinutes())}`;

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  ).getTime();
  const dayDiff = Math.round((startOfTarget - startOfToday) / DAY);

  if (dayDiff === 0) return `今天 ${time}`;
  if (dayDiff === -1) return `昨天 ${time}`;
  return `${target.getMonth() + 1}月${target.getDate()}日 ${time}`;
}

/** 「3 分钟前」/「昨天 14:02」/「10月26日 09:12」 */
export function formatLastSync(timestamp: number | null): string {
  if (!timestamp) return '还没有同步过';

  const diff = Date.now() - timestamp;
  if (diff < 60 * 1000) return '刚刚';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < DAY) return `${Math.floor(diff / 3600000)} 小时前`;

  const date = new Date(timestamp);
  return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}
