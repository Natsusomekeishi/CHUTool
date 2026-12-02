/**
 * EAMS 服务端渲染页面的 HTML 解析。
 *
 * 实测结论：
 *  - 学籍 `/stdDetail.action`：服务端渲染，「标签：值」成对出现 ✅
 *  - 考试 `/stdExamTable.action`：服务端渲染「学期上课列表」✅，考试安排由 JS 填充
 *  - 成绩 `/teach/grade/course/person.action`：页面是骨架，数据由 `person!search.action` 返回的片段填充
 *  - 课表 `/courseTableForStd.action`：网格由服务端输出到 `#manualArrangeCourseTable`
 */

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

export function decode(input: string) {
  return input
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCharCode(Number(code)));
}

/** 单元格文本：保留 <br> 换行，去掉其它标签 */
function cellText(html: string) {
  return decode(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' '))
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

type RawTable = { id: string; headers: string[]; rows: string[][][] };

/** 提取页面内所有表格：rows[行][列] = 单元格的「多行」文本数组 */
function extractTables(html: string): RawTable[] {
  const tables: RawTable[] = [];
  const tableMatches = html.match(/<table[^>]*>[\s\S]*?<\/table>/gi) ?? [];

  for (const tableHtml of tableMatches) {
    const id = /id="([^"]+)"/.exec(tableHtml.slice(0, 200))?.[1] ?? '';
    const rowMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
    const rows: string[][][] = [];

    for (const rowHtml of rowMatches) {
      const cells = rowHtml.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) ?? [];
      if (!cells.length) continue;
      rows.push(cells.map((cell) => cellText(cell).split('\n')));
    }

    if (rows.length) {
      tables.push({ id, headers: (rows[0] ?? []).map((cell) => cell.join(' ').trim()), rows });
    }
  }

  return tables;
}

function columnIndex(headers: string[], keywords: string[]) {
  for (const keyword of keywords) {
    const index = headers.findIndex((header) => header.includes(keyword));
    if (index >= 0) return index;
  }
  return -1;
}

/* ------------------------------------------------------------------ */
/* 学籍                                                                */
/* ------------------------------------------------------------------ */

export function parseProfile(html: string) {
  const student: Record<string, string> = {};
  const cellMatches = html.match(/<td[^>]*>[\s\S]*?<\/td>/gi) ?? [];
  const texts = cellMatches.map((cell) => cellText(cell).replace(/\n/g, ' ').trim());

  for (let i = 0; i < texts.length - 1; i += 1) {
    const label = texts[i];
    if (!label.endsWith('：')) continue;
    const key = label.replace(/：$/, '');
    const value = texts[i + 1];
    if (key && value && !student[key]) student[key] = value;
  }

  const body = decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');
  const term = /(\d{4}-\d{4}学年第[12]学期)/.exec(body)?.[1] ?? '';
  const week = Number(/第(\d+)教学周/.exec(body)?.[1] ?? 0);

  return { student, term, week };
}

/* ------------------------------------------------------------------ */
/* 课表                                                                */
/* ------------------------------------------------------------------ */

type ParsedCourse = {
  name: string;
  code: string;
  teacher: string;
  day: number;
  period: number;
  weeks: string;
  location: string;
  credits: string;
  category: string;
  periods?: number[];
};

/**
 * 课表解析（真实结构）。
 *
 * EAMS 的课表格子由页面 JS 填：`#manualArrangeCourseTable` 里的 TD 全是空的，
 * 数据以 `activity = new TaskActivity(...)` + `index = N; table0.activities[index] = activity` 形式内嵌。
 *
 * TaskActivity 参数（实测）：
 *   0 教师ID列表 / 1 教师姓名列表 / 2 课程ID / 3 课程名 / 4 课程代码
 *   5 教室ID / 6 教室名 / 7 周次位图 / 8 null / 9 "" / 10 助教 / 11 ""
 *
 * 格子下标换算：index = 星期(0=周一) * unitCount + 节次(0 起)
 */
function splitJsArgs(raw: string) {
  const args: string[] = [];
  let current = '';
  let quote: string | null = null;
  for (const ch of raw) {
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ',') {
      args.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  args.push(current.trim());
  return args;
}

/** 解析形如 `4*unitCount+4` 的下标表达式（只支持整数 + 与 *） */
function evalIndex(expression: string, unitCount: number): number {
  const normalized = expression.replace(/unitCount/g, String(unitCount)).replace(/\s+/g, '');
  if (!/^[\d+*]+$/.test(normalized)) return NaN;
  return normalized
    .split('+')
    .map((term) =>
      term
        .split('*')
        .map(Number)
        .reduce((acc, value) => acc * value, 1)
    )
    .reduce((acc, value) => acc + value, 0);
}

export function parseCourseActivities(html: string): ParsedCourse[] {
  const unitCount = Number(/var\s+unitCount\s*=\s*(\d+)\s*;/.exec(html)?.[1] ?? 0);
  if (!unitCount) return [];

  const activities: { pos: number; args: string[] }[] = [];
  const activityRe = /new\s+TaskActivity\(([\s\S]*?)\)\s*;/g;
  let match: RegExpExecArray | null;
  while ((match = activityRe.exec(html))) {
    activities.push({ pos: match.index, args: splitJsArgs(match[1]) });
  }
  if (!activities.length) return [];

  const cells: { index: number; args: string[] }[] = [];
  const assignRe =
    /index\s*=\s*([^;]+);\s*table0\.activities\[index\]\[table0\.activities\[index\]\.length\]\s*=\s*activity\s*;/g;
  while ((match = assignRe.exec(html))) {
    const index = evalIndex(match[1], unitCount);
    if (!Number.isFinite(index)) continue;
    const activity = activities.filter((item) => item.pos < match!.index).pop();
    if (activity) cells.push({ index, args: activity.args });
  }

  const parsed: ParsedCourse[] = [];
  for (const cell of cells) {
    const args = cell.args;
    // 参数 0/1 是 join(',') 表达式、3 是变量名，真正的名字在 activity 前面的变量定义里
    const preamble = activities.find((item) => item.args === args)?.pos ?? 0;
    const context = html.slice(Math.max(0, preamble - 1200), preamble);
    const courseName = [...context.matchAll(/var\s+courseName\s*=\s*"([^"]*)"/g)].pop()?.[1] ?? '';
    const teacher = [...context.matchAll(/name\s*:\s*"([^"]*)"/g)].pop()?.[1] ?? '';

    const rawName = courseName || args[3] || '';
    // 去掉名称后面的课程序号：城乡系统分析方法(41ZY1206.01) → 城乡系统分析方法
    const name = rawName.replace(/\([0-9A-Za-z._-]+\)\s*$/, '').trim();
    if (!name) continue;

    const day = Math.floor(cell.index / unitCount) + 1; // 1 = 周一
    const period = (cell.index % unitCount) + 1;
    if (day < 1 || day > 7) continue;

    parsed.push({
      name,
      code: args[4] ?? '',
      teacher,
      day,
      period,
      weeks: '',
      location: (args[6] ?? '').replace(/[☆*▲△]/g, '').trim(),
      credits: '',
      category: '',
    });
  }

  return parsed;
}

/** 课程明细表（学分 / 类别 / 起始周），用于补充课表 */
export function parseCourseDetails(html: string) {
  const map = new Map<string, { credits: string; category: string; code: string; weeks: string }>();
  const tables = extractTables(html);
  for (const table of tables) {
    const nameIndex = columnIndex(table.headers, ['课程名称']);
    if (nameIndex < 0) continue;
    const creditIndex = columnIndex(table.headers, ['学分']);
    const categoryIndex = columnIndex(table.headers, ['课程类别']);
    const codeIndex = columnIndex(table.headers, ['课程代码']);
    const weekIndex = columnIndex(table.headers, ['起始周']);

    table.rows.slice(1).forEach((row) => {
      const name = row[nameIndex]?.join(' ').trim();
      if (!name) return;
      map.set(name, {
        credits: creditIndex >= 0 ? row[creditIndex]?.join(' ').trim() ?? '' : '',
        category: categoryIndex >= 0 ? row[categoryIndex]?.join(' ').trim() ?? '' : '',
        code: codeIndex >= 0 ? row[codeIndex]?.join(' ').trim() ?? '' : '',
        weeks: weekIndex >= 0 ? row[weekIndex]?.join(' ').trim() ?? '' : '',
      });
    });
  }
  return map;
}

export function parseCourses(html: string): ParsedCourse[] {
  const raw = parseCourseActivities(html);
  if (!raw.length) return [];

  const details = parseCourseDetails(html);

  // 同一门课跨节次时合并
  const merged: ParsedCourse[] = [];
  for (const course of raw) {
    const found = merged.find(
      (item) =>
        item.name === course.name && item.day === course.day && item.location === course.location
    );
    if (found) {
      found.periods = [...(found.periods ?? [found.period]), course.period];
    } else {
      merged.push({ ...course, periods: [course.period] });
    }
  }

  return merged.map((course) => {
    const extra = details.get(course.name);
    return {
      ...course,
      credits: extra?.credits ?? '',
      category: extra?.category ?? '',
      code: course.code || extra?.code || '',
      weeks: extra?.weeks ?? '',
    };
  });
}

/* ------------------------------------------------------------------ */
/* 成绩 / 考试                                                         */
/* ------------------------------------------------------------------ */

/** 「2025-2026 1」/「2025-2026学年 第1学期」→「2025-2026 第1学期」 */
export function normalizeTerm(raw: string) {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim();
  const year = /(\d{4})-(\d{4})/.exec(text);
  if (!year) return text;

  // 学年之后的部分里找学期号；写成一段段判断，避免可选中文出现在正则尾部
  const rest = text.slice(year.index + year[0].length);
  const termNo = /([12])/.exec(rest)?.[1];
  return termNo ? `${year[1]}-${year[2]} 第${termNo}学期` : `${year[1]}-${year[2]}`;
}

export function parseGrades(html: string) {
  const tables = extractTables(html);
  const grades: {
    term: string;
    code: string;
    name: string;
    category: string;
    credit: string;
    score: string;
    point: string;
  }[] = [];

  for (const table of tables) {
    const nameIndex = columnIndex(table.headers, ['课程名称']);
    if (nameIndex < 0) continue;
    const termIndex = columnIndex(table.headers, ['学年学期']);
    const creditIndex = columnIndex(table.headers, ['学分']);
    // 历史成绩表的列是 期中/期末/平时/总评/实验/最终，必须优先取「总评成绩」
    const scoreIndex = columnIndex(table.headers, ['总评成绩', '最终', '总成绩', '成绩']);
    const pointIndex = columnIndex(table.headers, ['绩点']);
    const codeIndex = columnIndex(table.headers, ['课程代码']);
    const categoryIndex = columnIndex(table.headers, ['课程类别']);

    table.rows.slice(1).forEach((row) => {
      const name = row[nameIndex]?.join(' ').trim();
      if (!name) return;
      grades.push({
        term: termIndex >= 0 ? normalizeTerm(row[termIndex]?.join(' ') ?? '') : '',
        code: codeIndex >= 0 ? row[codeIndex]?.join(' ').trim() ?? '' : '',
        name,
        category: categoryIndex >= 0 ? row[categoryIndex]?.join(' ').trim() ?? '' : '',
        credit: creditIndex >= 0 ? row[creditIndex]?.join(' ').trim() ?? '' : '',
        score: scoreIndex >= 0 ? row[scoreIndex]?.join(' ').trim() ?? '' : '',
        point: pointIndex >= 0 ? row[pointIndex]?.join(' ').trim() ?? '' : '',
      });
    });
  }

  return grades;
}

/**
 * 「计划完成情况」页（`/myPlanCompl.action`）。
 * 页头一行就是官方数据：`要求学分/实修学分: 173 / 87  GPA: 3.5`
 * —— 这是学校自己算的 GPA，比本地按成绩加权更权威。
 */
export function parsePlanCompl(html: string) {
  const body = decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');

  const gpa = Number(/GPA[:：]\s*([\d.]+)/i.exec(body)?.[1] ?? 0);
  const credits =
    /要求学分\s*\/\s*实修学分[:：]\s*([\d.]+)\s*\/\s*([\d.]+)/.exec(body) ?? [];

  return {
    gpa: Number.isFinite(gpa) && gpa > 0 ? gpa : 0,
    requiredCredits: Number(credits[1] ?? 0),
    earnedCredits: Number(credits[2] ?? 0),
  };
}

/**
 * 「我的考试」表格（`/stdExamTable!examTable.action?examBatch.id=0`）。
 *
 * 实测表头：`课程序号 | 课程名称 | 考试类别 | 考试日期 | 考试安排 | 考试地点 | 考场 座位号 | 考试情况 | 其它说明`
 * 注意时间列叫「考试安排」而不是「考试时间」，且未排考的格子写的是「时间未安排 / 地点未安排」。
 */
export function parseExams(html: string) {
  const tables = extractTables(html);
  const exams: {
    course: string;
    type: string;
    date: string;
    time: string;
    location: string;
    seat: string;
  }[] = [];

  for (const table of tables) {
    const nameIndex = columnIndex(table.headers, ['课程名称', '考试科目']);
    const timeIndex = columnIndex(table.headers, ['考试时间', '考试安排', '时间']);
    if (nameIndex < 0 || timeIndex < 0) continue;

    const typeIndex = columnIndex(table.headers, ['考试类别', '类别']);
    const dateIndex = columnIndex(table.headers, ['考试日期', '日期']);
    const placeIndex = columnIndex(table.headers, ['考试地点', '考场', '地点']);
    const seatIndex = columnIndex(table.headers, ['座位号', '座位']);
    const cell = (row: string[][], index: number) =>
      index >= 0 ? (row[index]?.join(' ').trim() ?? '') : '';

    table.rows.slice(1).forEach((row) => {
      const course = cell(row, nameIndex);
      if (!course) return;
      exams.push({
        course,
        type: cell(row, typeIndex),
        // 日期列里可能写的是「时间未安排」，交给下层统一判定
        date: cell(row, dateIndex) || cell(row, timeIndex),
        time: cell(row, timeIndex),
        location: cell(row, placeIndex),
        seat: cell(row, seatIndex),
      });
    });
  }

  return exams;
}

/** 把抓到的页面 HTML 汇总成与 WebView 通道一致的数据结构 */
export function parseEamsPages(pages: {
  courseTable?: string;
  grades?: string;
  exams?: string;
  profile?: string;
  home?: string;
  plan?: string;
}): Record<string, unknown> {
  const payload: Record<string, unknown> = {};

  if (pages.plan) {
    const plan = parsePlanCompl(pages.plan);
    if (plan.gpa || plan.earnedCredits || plan.requiredCredits) payload.plan = plan;
  }

  if (pages.courseTable) {
    const courses = parseCourses(pages.courseTable);
    if (courses.length) payload.courseTable = { courses };
  }
  if (pages.grades) {
    const grades = parseGrades(pages.grades);
    if (grades.length) payload.grades = { grades };
  }
  if (pages.exams) {
    // 考试只看当前学期：抓不到就是「本学期没有排考」，**不回退到上个学期**
    payload.exams = { exams: parseExams(pages.exams) };
  }
  if (pages.profile) {
    const profile = parseProfile(pages.profile);
    payload.profile = profile;
  }

  // 学期与教学周优先取首页文本（学籍页没有这两个信息）
  if (pages.home) {
    const body = decode(pages.home.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');
    const term = /(\d{4}-\d{4}\s*学年第\s*[12]\s*学期)/.exec(body)?.[1]?.replace(/\s/g, '');
    const week = Number(/第\s*(\d+)\s*教学周/.exec(body)?.[1] ?? 0);
    if (term || week) {
      const current = (payload.profile as { student?: Record<string, string>; term?: string; week?: number }) ?? {};
      payload.profile = {
        ...current,
        term: current.term || term,
        week: current.week || week || undefined,
      };
    }
  } else if (pages.home) {
    const body = decode(pages.home.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');
    const profile: { student?: Record<string, string>; term?: string; week?: number } = {};
    const term = /(\d{4}-\d{4}学年第[12]学期)/.exec(body)?.[1];
    const week = Number(/第(\d+)教学周/.exec(body)?.[1] ?? 0);
    if (term) profile.term = term;
    if (week) profile.week = week;
    payload.profile = profile;
  }

  return payload;
}
