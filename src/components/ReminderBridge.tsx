import { useEffect } from 'react';
import { Platform } from 'react-native';

import { buildNotices } from '../services/reminders';
import { useCampus } from '../state/CampusContext';
import { useSettings } from '../state/SettingsContext';

/**
 * 把提醒同步到系统通知（仅 iOS / Android）。
 *
 * 数据或偏好一变就全量重排未来 14 天的本地通知；Web 端直接跳过，
 * 网页预览里通过「消息通知」弹层查看同样的内容。
 */
export function ReminderBridge() {
  const campus = useCampus();
  const { reminders, periodArea, hydrated } = useSettings();

  const signature = JSON.stringify([campus.data?.fetchedAt ?? 0, periodArea, reminders]);

  useEffect(() => {
    if (Platform.OS === 'web' || !hydrated || !campus.data) return;

    let cancelled = false;
    void (async () => {
      try {
        const notices = buildNotices(campus.data, reminders, periodArea);
        const scheduler = await import('../services/notificationScheduler');
        if (!cancelled) await scheduler.applyNotices(notices);
      } catch {
        // 通知权限被拒或系统不支持时静默失败，不影响 App 其它功能
      }
    })();

    return () => {
      cancelled = true;
    };
    // signature 已经涵盖了 reminders / periodArea / 同步时间的变化
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, hydrated]);

  return null;
}
