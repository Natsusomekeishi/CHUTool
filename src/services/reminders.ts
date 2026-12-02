/**
 * 提醒（课前 / 考前 / 前一天晚上）的偏好模型与通知内容生成。
 *
 * 这里是**纯函数**：根据同步下来的课表、考试和用户偏好算出「什么时间提醒什么内容」。
 *  - `buildNotices`   → 还没到点的提醒（交给系统通知排队）
 *
 * 「消息通知」里的未读 / 历史不在这里算：它只看 `notificationScheduler` 真正排进
 * 系统队列的日志（`storage.getNoticeLog()`），没排过的提醒不会凭空出现在历史里。
 *
 * 真正的系统通知由 `notificationScheduler.ts` 投递（仅 iOS / Android；
 * Web 端用「消息通知」列表展示同样的内容）。
 */
import type { CampusData, CampusExam } from './campusClient';
import { courseTime, type PeriodArea } from './periodTimes';
import { courseRunsInWeek, mondayOf, weekNumberOf, weekSpecCache } from './termWeeks';

export type ReminderPrefs = {
  /** 上课提醒总开关 */
  classEnabled: boolean;
  /** 课前多少分钟提醒，可多选 */
  classLeadMinutes: number[];
  /** 考试提醒总开关 */
  examEnabled: boolean;
  /** 考前几天提醒，可多选 */
  examLeadDays: number[];
  /** 前一天晚上提醒明天的课 */
  digestEnabled: boolean;
  /** 前一天晚上的提醒时刻，`HH:mm` */
  digestTime: string;
};

export const CLASS_LEAD_OPTIONS = [15, 30, 45, 60] as const;
export const EXAM_LEAD_OPTIONS = [1, 3, 5, 7] as const;
/** 前一天晚上的提醒时刻：晚 9 点 ~ 12 点（00:00 = 当天零点） */
export const DIGEST_TIME_OPTIONS = ['21:00', '22:00', '23:00', '00:00'] as const;

export const DEFAULT_REMINDERS: ReminderPrefs = {
  classEnabled: true,
  /** 默认课前 30 分钟 */
  classLeadMinutes: [30],
  examEnabled: true,
  /** 默认考前 7 天 */
  examLeadDays: [7],
  /** 默认开启「前一天晚上提醒明天的课」 */
  digestEnabled: true,
  /** 默认晚上 10 点 */
  digestTime: '22:00',
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** 上课提醒往后看这么多天（排通知用） */
const CLASS_HORIZON_DAYS = 7;
/** 考试提醒可以看得远一点（考试本来就稀疏） */
const EXAM_HORIZON_DAYS = 30;
/** 往前回看这么多天，用来生成「通知历史」 */
const LOOKBACK_DAYS = 7;
/** iOS 最多只保留 64 条待触发本地通知，留点余量 */
export const MAX_NOTICES = 60;

const WEEKDAY_LABEL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const sortedUnique = (values: number[], allowed: readonly number[], fallback: number[]) => {
  const picked = [...new Set(values.filter((value) => allowed.includes(value)))].sort(
    (a, b) => a - b
  );
  return picked.length ? picked : [...fallback];
};

/** 把外部传进来的配置洗成合法值（选项之外的数字直接丢掉） */
export function sanitizeReminders(input: Partial<ReminderPrefs> | null | undefined): ReminderPrefs {
  const raw = input ?? {};
  return {
    classEnabled: raw.classEnabled ?? DEFAULT_REMINDERS.classEnabled,
    classLeadMinutes: sortedUnique(
      Array.isArray(raw.classLeadMinutes) ? raw.classLeadMinutes : DEFAULT_REMINDERS.classLeadMinutes,
      CLASS_LEAD_OPTIONS,
      DEFAULT_REMINDERS.classLeadMinutes
    ),
    examEnabled: raw.examEnabled ?? DEFAULT_REMINDERS.examEnabled,
    examLeadDays: sortedUnique(
      Array.isArray(raw.examLeadDays) ? raw.examLeadDays : DEFAULT_REMINDERS.examLeadDays,
      EXAM_LEAD_OPTIONS,
      DEFAULT_REMINDERS.examLeadDays
    ),
    digestEnabled: raw.digestEnabled ?? DEFAULT_REMINDERS.digestEnabled,
    digestTime: DIGEST_TIME_OPTIONS.includes(
      (raw.digestTime ?? '') as (typeof DIGEST_TIME_OPTIONS)[number]
    )
      ? raw.digestTime!
      : DEFAULT_REMINDERS.digestTime,
  };
}

export type ReminderNotice = {
  id: string;
  kind: 'exam' | 'class' | 'digest';
  title: string;
  body: string;
  /** 触发时间（Unix 毫秒） */
  at: number;
};

function atHM(date: Date, hour: number, minute: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, 0, 0);
}

function startOfDay(ms: number) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function parseDay(text: string) {
  const match = /(\d{4})-(\d{2})-(\d{2})/.exec(text ?? '');
  if (!match) return null;
  const [, year, month, day] = match;
  return new Date(Number(year), Number(month) - 1, Number(day));
}

function examLabel(exam: CampusExam) {
  const day = parseDay(exam.date);
  const dateText = day ? `${day.getMonth() + 1}月${day.getDate()}日 ${WEEKDAY_LABEL[day.getDay()]}` : '';
  return [dateText, exam.time, exam.location].filter(Boolean).join(' · ');
}

/**
 * 生成 [now - LOOKBACK_DAYS, now + 远期] 区间内的所有提醒（不按前后过滤，也不截断）。
 * 上层 `buildNotices` 只取未来那部分。
 */
function collectNotices(
  data: CampusData | null,
  prefs: ReminderPrefs,
  area: PeriodArea,
  now: number
): ReminderNotice[] {
  if (!data) return [];

  const notices: ReminderNotice[] = [];
  const anchor = mondayOf(new Date(data.fetchedAt || now));
  const week = data.week ?? 0;
  const firstDay = startOfDay(now);

  /* ---------------- 考试提醒 ---------------- */
  if (prefs.examEnabled) {
    for (const exam of data.exams) {
      const day = parseDay(exam.date);
      if (!day || exam.pending) continue;

      for (const lead of prefs.examLeadDays) {
        // 提前 N 天的上午 9 点提醒
        const at = atHM(new Date(day.getTime() - lead * DAY_MS), 9, 0).getTime();
        if (at > now + EXAM_HORIZON_DAYS * DAY_MS) continue;
        if (at < now - LOOKBACK_DAYS * DAY_MS) continue;
        notices.push({
          id: `exam-${exam.id}-${lead}`,
          kind: 'exam',
          title: `距离《${exam.name}》考试还有 ${lead} 天`,
          body: `${exam.type || '考试'} · ${examLabel(exam)}${exam.seat ? ` · ${exam.seat} 号` : ''}`,
          at,
        });
      }
    }
  }

  /* ---------------- 上课提醒 ---------------- */
  if (prefs.classEnabled) {
    const cache = weekSpecCache(data.courses.map((course) => course.weeks));

    for (let offset = -LOOKBACK_DAYS; offset < CLASS_HORIZON_DAYS; offset += 1) {
      const date = new Date(firstDay + offset * DAY_MS);
      // JS getDay(): 0 = 周日，课表里 weekday: 1 = 周一
      const weekday = date.getDay() === 0 ? 7 : date.getDay();
      const teachingWeek = weekNumberOf(date, anchor, week);

      for (const course of data.courses) {
        if (course.weekday !== weekday) continue;
        if (!courseRunsInWeek(course.weeks, teachingWeek, cache)) continue;

        const { start } = courseTime(area, course.startPeriod, course.endPeriod);
        const [hour, minute] = start.split(':').map(Number);
        if (!Number.isFinite(hour) || !Number.isFinite(minute)) continue;

        for (const lead of prefs.classLeadMinutes) {
          const at = atHM(date, hour, minute).getTime() - lead * 60_000;
          notices.push({
            id: `class-${course.id}-${date.getTime()}-${lead}`,
            kind: 'class',
            title: `${lead} 分钟后上课：${course.name}`,
            body: [start, course.location, course.teacher].filter(Boolean).join(' · '),
            at,
          });
        }
      }
    }
  }

  /* ---------------- 前一天晚上提醒 ---------------- */
  if (prefs.digestEnabled) {
    const [hour, minute] = prefs.digestTime.split(':').map(Number);
    /** 00:00 就是「前一天晚上 12 点」= 当天零点，提醒的是当天的课 */
    const isMidnight = hour === 0 && minute === 0;
    const cache = weekSpecCache(data.courses.map((course) => course.weeks));

    for (let offset = -LOOKBACK_DAYS; offset < CLASS_HORIZON_DAYS; offset += 1) {
      const sendDay = new Date(firstDay + offset * DAY_MS);
      const at = atHM(sendDay, hour, minute).getTime();

      const classDay = isMidnight ? sendDay : new Date(firstDay + (offset + 1) * DAY_MS);
      const weekday = classDay.getDay() === 0 ? 7 : classDay.getDay();
      const teachingWeek = weekNumberOf(classDay, anchor, week);

      const dayCourses = data.courses
        .filter(
          (course) =>
            course.weekday === weekday && courseRunsInWeek(course.weeks, teachingWeek, cache)
        )
        .map((course) => ({
          name: course.name,
          start: courseTime(area, course.startPeriod, course.endPeriod).start,
          location: course.location,
        }))
        .sort((a, b) => a.start.localeCompare(b.start));

      if (!dayCourses.length) continue;

      notices.push({
        id: `digest-${classDay.getTime()}`,
        kind: 'digest',
        title: `${isMidnight ? '今天' : '明天'}有 ${dayCourses.length} 节课`,
        body: dayCourses
          .map(
            (course) =>
              `${course.start} ${course.name}${course.location ? `（${course.location}）` : ''}`
          )
          .join('　'),
        at,
      });
    }
  }

  return notices;
}

/**
 * 还没到点的提醒（系统通知用）。按时间升序，最多 MAX_NOTICES 条。
 */
export function buildNotices(
  data: CampusData | null,
  prefs: ReminderPrefs,
  area: PeriodArea,
  now = Date.now()
): ReminderNotice[] {
  return collectNotices(data, prefs, area, now)
    .filter((notice) => notice.at > now)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_NOTICES);
}

/**
 * 还没到点的提醒（系统通知用）。按时间升序，最多 MAX_NOTICES 条。
 */
/** 消息通知里的「什么时候提醒」文案 */
export function noticeTimeText(at: number, now = Date.now()) {
  const target = new Date(at);
  const time = `${String(target.getHours()).padStart(2, '0')}:${String(
    target.getMinutes()
  ).padStart(2, '0')}`;
  const days = Math.round((startOfDay(at) - startOfDay(now)) / DAY_MS);
  if (days === 0) return `今天 ${time}`;
  if (days === 1) return `明天 ${time}`;
  if (days === -1) return `昨天 ${time}`;
  if (days === 2) return `后天 ${time}`;
  if (days === -2) return `前天 ${time}`;
  return `${target.getMonth() + 1}月${target.getDate()}日 ${WEEKDAY_LABEL[target.getDay()]} ${time}`;
}
