/**
 * 教学周计算。
 *
 * 教务系统给的课表是「整学期」的网格，每门课只在 `weeks` 指定的周次上课
 * （例如 `1-10,12-13`、`4-11`、`9-10,12-13,15-18`）。
 * 只有按教学周过滤，月历上的色点和当天的课程列表才和真实上课情况一致。
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** 该日期所在周的周一（本地零点） */
export function mondayOf(date: Date): Date {
  const base = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return new Date(base.getTime() - ((base.getDay() + 6) % 7) * DAY_MS);
}

/**
 * 某一天属于第几个教学周。
 * 教务系统只告诉「同步那天是第几周」，以此为一周之锚，按自然周前后推算。
 */
export function weekNumberOf(date: Date, anchorMonday: Date, anchorWeek: number): number {
  if (!anchorWeek) return 0;
  const weeksApart = Math.round((mondayOf(date).getTime() - anchorMonday.getTime()) / (DAY_MS * 7));
  return anchorWeek + weeksApart;
}

/**
 * 解析周次描述，返回包含的小节周集合；无法解析时返回 null（表示「每周都上」）。
 * 支持：`1-10,12-13`、`1-16单`、`2-16双`、`3-14`、`5`，中英文标点与空格混用也可以。
 */
export function parseWeekSpec(spec?: string): Set<number> | null {
  const text = (spec ?? '').trim();
  if (!text) return null;

  const weeks = new Set<number>();
  const chunks = text.split(/[,，;；、/\s]+/).filter(Boolean);

  for (const chunk of chunks) {
    const match = /^(\d{1,2})(?:\s*[-~－—]\s*(\d{1,2}))?\s*(单|双)?$/.exec(chunk);
    if (!match) continue;

    const from = Number(match[1]);
    const to = match[2] ? Number(match[2]) : from;
    const parity = match[3];

    for (let week = Math.min(from, to); week <= Math.max(from, to); week += 1) {
      if (parity === '单' && week % 2 === 0) continue;
      if (parity === '双' && week % 2 === 1) continue;
      if (week > 0) weeks.add(week);
    }
  }

  return weeks.size ? weeks : null;
}

/** 解析结果的缓存，避免每次都重新解析字符串 */
export function weekSpecCache(specs: (string | undefined)[]) {
  const cache = new Map<string | undefined, Set<number> | null>();
  for (const spec of specs) {
    if (!cache.has(spec)) cache.set(spec, parseWeekSpec(spec));
  }
  return cache;
}

/** 这门课在第 week 周是否要上课 */
export function courseRunsInWeek(
  spec: string | undefined,
  week: number,
  cache?: Map<string | undefined, Set<number> | null>
): boolean {
  if (week <= 0) return true; // 周次未知时不隐藏课程
  const parsed = cache ? cache.get(spec) ?? parseWeekSpec(spec) : parseWeekSpec(spec);
  if (!parsed) return true; // 没有周次信息 → 视为每周都上
  return parsed.has(week);
}

/** 两门课的周次是否有重叠（有一周同时在就算），无法解析时视为重叠 */
export function weekSpecsIntersect(
  a: string | undefined,
  b: string | undefined,
  cache?: Map<string | undefined, Set<number> | null>
): boolean {
  const left = cache ? cache.get(a) ?? parseWeekSpec(a) : parseWeekSpec(a);
  const right = cache ? cache.get(b) ?? parseWeekSpec(b) : parseWeekSpec(b);
  if (!left || !right) return true;
  for (const week of left) {
    if (right.has(week)) return true;
  }
  return false;
}
