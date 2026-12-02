/**
 * 系统通知投递（仅 iOS / Android）。
 *
 * Web 端不会走到这里：`reminders.ts` 里的 `buildNotices` 是纯计算，
 * 网页预览用「消息通知」弹层展示同样的内容即可，不需要浏览器推送权限。
 */
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import * as Notifications from 'expo-notifications';

import { pruneNotices } from './noticeLog';
import type { ReminderNotice } from './reminders';
import { storage } from './storage';

const CHANNEL_ID = 'chutool-reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** 申请通知权限；已授权则直接返回 true */
export async function ensureNotificationPermission() {
  const current = await Notifications.getPermissionsAsync();
  const granted = current.granted || current.ios?.status === IosAuthorizationStatus.PROVISIONAL;
  if (granted) return true;

  const next = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: false, allowSound: true },
  });
  return next.granted || next.ios?.status === IosAuthorizationStatus.PROVISIONAL;
}

async function ensureChannel() {
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: '课程与考试提醒',
    importance: AndroidImportance.HIGH,
    sound: 'default',
  });
}

/**
 * 立刻推一条本地通知（例如「自动同步失败，请重新登录」）。
 * 没有权限或平台不支持时静默返回 false。
 */
export async function notifyNow(title: string, body: string) {
  const allowed = await ensureNotificationPermission();
  if (!allowed) return false;

  try {
    await ensureChannel();
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: 'default', data: { kind: 'sync' } },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * 重新排布未来 14 天的全部提醒。
 * 每次都先清空再重排：提醒内容是同步数据的派生结果，全量重建最不容易出错。
 */
export async function applyNotices(notices: ReminderNotice[]) {
  const allowed = await ensureNotificationPermission();
  if (!allowed) return { scheduled: 0, allowed: false };

  await ensureChannel();
  await Notifications.cancelAllScheduledNotificationsAsync();

  const queued: ReminderNotice[] = [];
  for (const notice of notices) {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: notice.title,
          body: notice.body,
          sound: 'default',
          data: { kind: notice.kind },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(notice.at),
          channelId: CHANNEL_ID,
        },
      });
      queued.push(notice);
    } catch {
      // 单条失败不影响其它提醒
    }
  }

  await recordQueued(queued);
  return { scheduled: queued.length, allowed: true };
}

/**
 * 把「已经排进系统通知队列」的提醒记到本地日志。
 *
 * 消息通知里的未读 / 历史只认这份日志：
 * - 已经过去时间点的（`at <= now`）= 真的发出过 → 当历史保留；
 * - 还没到点的（`at > now`）= 只认这一轮刚排上的，上一轮被取消的就丢掉；
 * - App 没运行、没同步过，根本没排过的提醒不会凭空出现在历史里。
 *
 * 保留策略：**没读过的都留着**（超过两周才清），已读的过一周就清。
 */
async function recordQueued(queued: ReminderNotice[]) {
  const [prev, readAt] = await Promise.all([storage.getNoticeLog(), storage.getNoticeReadAt()]);
  const now = Date.now();
  const kept: ReminderNotice[] = [];

  for (const raw of prev ?? []) {
    const item = raw as unknown as ReminderNotice;
    if (!item?.id || typeof item.at !== 'number') continue;
    // 未来时间点但这一轮没排上 → 说明已被取消，不算数
    if (item.at > now) continue;
    kept.push(item);
  }
  kept.push(...queued);

  const list = pruneNotices(kept, readAt, now);

  try {
    await storage.setNoticeLog(list);
  } catch {
    // 写日志失败不影响通知本身
  }
}

export async function clearNotices() {
  await Notifications.cancelAllScheduledNotificationsAsync();
}
