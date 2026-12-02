/**
 * 长安大学教学时间安排表（第十一节为晚课加排，按前序节奏顺延）。
 *
 * 数据来源：学校公布的《长安大学教学时间安排表（北校区）/（南校区）》。
 * 作息调整时只改这里。
 */

export type PeriodArea = 'north' | 'south';

export type PeriodTime = { start: string; end: string };

export const AREA_LABEL: Record<PeriodArea, string> = {
  north: '北校区',
  south: '南校区',
};

export const AREA_HINT: Record<PeriodArea, string> = {
  north: '8:30 上课，19:50 晚课第二小节',
  south: '8:00 上课，19:55 晚课第二小节',
};

/** 北校区（渭水） */
const NORTH: PeriodTime[] = [
  { start: '08:30', end: '09:15' }, // 1
  { start: '09:20', end: '10:05' }, // 2
  { start: '10:25', end: '11:10' }, // 3
  { start: '11:15', end: '12:00' }, // 4
  { start: '14:00', end: '14:45' }, // 5
  { start: '14:50', end: '15:35' }, // 6
  { start: '15:55', end: '16:40' }, // 7
  { start: '16:45', end: '17:30' }, // 8
  { start: '19:00', end: '19:45' }, // 9
  { start: '19:50', end: '20:35' }, // 10
  { start: '20:40', end: '21:25' }, // 11
];

/** 南校区 */
const SOUTH: PeriodTime[] = [
  { start: '08:00', end: '08:45' }, // 1
  { start: '08:55', end: '09:40' }, // 2
  { start: '10:10', end: '10:55' }, // 3
  { start: '11:05', end: '11:50' }, // 4
  { start: '14:00', end: '14:45' }, // 5
  { start: '14:55', end: '15:40' }, // 6
  { start: '16:00', end: '16:45' }, // 7
  { start: '16:55', end: '17:40' }, // 8
  { start: '19:00', end: '19:45' }, // 9
  { start: '19:55', end: '20:40' }, // 10
  { start: '20:50', end: '21:35' }, // 11
];

export const PERIOD_TIMES: Record<PeriodArea, PeriodTime[]> = {
  north: NORTH,
  south: SOUTH,
};

/** 单节课时长 / 课间休息，仅用于作息表之外的节次顺延 */
const PERIOD_MINUTES = 45;
const BREAK_MINUTES = 5;

const toMinutes = (value: string) => {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
};

const toClock = (minutes: number) => {
  const hour = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

/**
 * 节次号 → 时间。
 * 教务系统偶有超出作息表定义的节次（`unitCount` 实测为 11，但有 12 节的脏数据），
 * 这类节次按「45 分钟课时 + 5 分钟课间」从最后一节继续顺推，不会算成第 1 节。
 */
export function periodTime(area: PeriodArea, period: number): PeriodTime {
  const table = PERIOD_TIMES[area] ?? NORTH;
  const index = Math.min(Math.max(Math.round(period), 1), table.length + 4);
  const known = table[index - 1];
  if (known) return known;

  const last = table[table.length - 1];
  const extra = index - table.length;
  const start = toMinutes(last.start) + extra * (PERIOD_MINUTES + BREAK_MINUTES);
  return { start: toClock(start), end: toClock(start + PERIOD_MINUTES) };
}

/** 一门课（含起止节次）在指定校区的时间段 */
export function courseTime(
  area: PeriodArea,
  startPeriod: number,
  endPeriod: number
): PeriodTime {
  return { start: periodTime(area, startPeriod).start, end: periodTime(area, endPeriod).end };
}

/** 从学籍里的「北校区（渭水）」这类文字猜测校区 */
export function guessArea(campusText?: string): PeriodArea {
  return campusText && campusText.includes('南') ? 'south' : 'north';
}
