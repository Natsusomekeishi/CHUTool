import type {
  CampusCourse,
  CampusExam,
  CampusGrade,
  CampusStudent,
} from './campusClient';
import { courseTime, type PeriodArea } from './periodTimes';

/** 按黄金角生成色相，保证每门课颜色唯一且相邻色差别大 */
function colorFor(index: number) {
  const hue = Math.round((index * 137.508) % 360);
  return {
    accent: `hsl(${hue}, 68%, 46%)`,
    accentSoft: `hsla(${hue}, 68%, 46%, 0.10)`,
  };
}

type RawCourse = {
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

type RawGrade = {
  term: string;
  code: string;
  name: string;
  category: string;
  credit: string;
  score: string;
  point: string;
};

type RawExam = {
  course: string;
  type?: string;
  date?: string;
  time: string;
  location: string;
  seat: string;
};

const num = (value: string) => {
  const match = String(value ?? '').match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
};

function normalizeCourses(list: RawCourse[], area: PeriodArea = 'north'): CampusCourse[] {
  const colorByKey = new Map<string, { accent: string; accentSoft: string }>();

  return list.map((item, index) => {
    const periods = (item.periods?.length ? item.periods : [item.period]).filter(
      (period) => Number.isFinite(period) && period > 0
    );
    const first = Math.min(...periods);
    const last = Math.max(...periods);
    const { start, end } = courseTime(area, first, last);

    if (!colorByKey.has(item.name)) {
      colorByKey.set(item.name, colorFor(colorByKey.size));
    }
    const color = colorByKey.get(item.name)!;

    return {
      id: `course-${index}`,
      name: item.name,
      teacher: item.teacher,
      location: item.location.replace(/[☆*]/g, '').trim(),
      weekday: item.day,
      startPeriod: first,
      endPeriod: last,
      start,
      end,
      weeks: item.weeks,
      hours: Math.max(last - first + 1, 1),
      tag: item.category || (item.credits ? `${item.credits} 学分` : ''),
      accent: color.accent,
      accentSoft: color.accentSoft,
    };
  });
}

function normalizeGrades(list: RawGrade[]): CampusGrade[] {  return list
    .map((item, index) => {
      const score = num(item.score);
      return {
        id: `grade-${index}`,
        term: item.term,
        name: item.name,
        credit: num(item.credit),
        score,
        gpa: item.point ? num(item.point) : 0,
        type: item.category,
      };
    })
    .filter((item) => item.name && item.score > 0);
}

/** 教务里的占位文字：「时间未安排」「地点未安 排」之类，都算未排考 */
const isUnset = (value: string) => /未\s*安\s*排|待\s*定/.test(String(value ?? ''));

function normalizeExams(list: RawExam[]): CampusExam[] {
  return list
    .map((item, index) => {
      const rawDate = item.date ?? item.time;
      const dateOnly = /\d{4}-\d{2}-\d{2}/.exec(rawDate)?.[0] ?? '';
      const timeOnly = /\d{1,2}:\d{2}\s*[~\-～]\s*\d{1,2}:\d{2}/.exec(item.time)?.[0] ?? '';
      const scheduled = Boolean(dateOnly) && !isUnset(rawDate);

      return {
        id: `exam-${index}`,
        name: item.course,
        type: item.type ?? '',
        date: scheduled ? dateOnly : '',
        time: scheduled ? timeOnly : '',
        location: isUnset(item.location) ? '' : item.location.replace(/[☆*]/g, '').trim(),
        seat: isUnset(item.seat) ? '' : item.seat.trim(),
        pending: !scheduled,
      };
    })
    .filter((item) => item.name)
    .sort((a, b) => {
      // 已排考的按时间先后排前面，未排考的排后面
      if (a.pending !== b.pending) return a.pending ? 1 : -1;
      return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
    });
}

/** 成绩里最新一个有数据的学期：「2025-2026 第2学期」排在「2026-2027 第1学期」前面 */
function latestGradeTerm(grades: CampusGrade[]): string | undefined {
  const terms = [...new Set(grades.map((item) => item.term).filter(Boolean))];
  if (!terms.length) return undefined;

  const rank = (term: string) => {
    const match = /(\d{4})-(\d{4}).*?([12])/.exec(term);
    if (!match) return null;
    // 用结束学年 + 学期号做排序键：2025-2026 第2学期 = 20262，2026-2027 第1学期 = 20271
    return Number(match[2]) * 10 + Number(match[3]);
  };

  return terms.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra === null || rb === null) return a.localeCompare(b);
    return ra - rb;
  })[terms.length - 1];
}

function normalizeStudent(raw: Record<string, string>): Partial<CampusStudent> {
  return {
    name: raw['姓名'],
    studentId: raw['学号'],
    college: raw['院系'] ?? raw['行政管理院系'],
    major: raw['专业'],
    className: raw['行政班级'],
    grade: raw['所在年级'],
    campus: raw['所属校区'],
    enrollYear: raw['所在年级'],
  };
}

export type NormalizedExtract = {
  courses?: CampusCourse[];
  grades?: CampusGrade[];
  /** 成绩实际所属的学期（本学期还没出成绩时就是上个学期） */
  gradesTerm?: string;
  exams?: CampusExam[];
  student?: Partial<CampusStudent>;
  term?: string;
  week?: number;
  /** 门户「计划完成情况」里的官方 GPA / 学分 */
  gpa?: number;
  requiredCredits?: number;
  earnedCredits?: number;
};

/** 把 WebView 里提取到的原始数据转成 App 使用的结构 */
export function normalizeExtracted(payload: Record<string, unknown>): NormalizedExtract {
  const result: NormalizedExtract = {};

  const coursePayload = payload.courseTable as { courses?: RawCourse[] } | undefined;
  if (coursePayload?.courses?.length) {
    result.courses = normalizeCourses(coursePayload.courses);
  }

  const gradePayload = payload.grades as { grades?: RawGrade[] } | undefined;
  if (gradePayload?.grades?.length) {
    result.grades = normalizeGrades(gradePayload.grades);
    result.gradesTerm = latestGradeTerm(result.grades);
  }

  const examPayload = payload.exams as { exams?: RawExam[] } | undefined;
  if (examPayload) {
    // 空数组也算结果（表示本学期确实没有考试），不能当成「没抓到」
    result.exams = normalizeExams(examPayload.exams ?? []);
  }

  const planPayload = payload.plan as
    | { gpa?: number; requiredCredits?: number; earnedCredits?: number }
    | undefined;
  if (planPayload) {
    if (planPayload.gpa) result.gpa = planPayload.gpa;
    if (planPayload.requiredCredits) result.requiredCredits = planPayload.requiredCredits;
    if (planPayload.earnedCredits) result.earnedCredits = planPayload.earnedCredits;
  }

  const profilePayload = payload.profile as
    | { student?: Record<string, string>; term?: string; week?: number }
    | undefined;
  if (profilePayload?.student) {
    result.student = normalizeStudent(profilePayload.student);
  }
  if (profilePayload?.term) result.term = profilePayload.term;
  if (profilePayload?.week) result.week = profilePayload.week;

  return result;
}
