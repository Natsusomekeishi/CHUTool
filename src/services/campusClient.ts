/**
 * 教务数据模型。
 * 这里只有类型与计算函数，**不含任何示例学生、示例课表或示例成绩**。
 */

export const CAMPUS_BASE_URL = 'http://bkjw.chd.edu.cn/eams';

export type Credentials = { username: string; password: string };

export type CampusStudent = {
  name: string;
  studentId: string;
  college: string;
  major: string;
  className: string;
  grade: string;
  campus: string;
  enrollYear: string;
};

export type CampusCourse = {
  id: string;
  name: string;
  teacher: string;
  location: string;
  /** 1 = 周一 */
  weekday: number;
  /** 起始小节（1 起） */
  startPeriod: number;
  /** 结束小节 */
  endPeriod: number;
  /** 按北校区作息换算的起止时间；实际展示时会按设置里的校区重新换算 */
  start: string;
  end: string;
  weeks: string;
  /** 这节课占几个小节（用于统计学时） */
  hours: number;
  tag: string;
  accent: string;
  accentSoft: string;
};

export type CampusGrade = {
  id: string;
  term: string;
  name: string;
  credit: number;
  score: number;
  gpa: number;
  type: string;
};

export type CampusExam = {
  id: string;
  name: string;
  /** 期中考试 / 期末考试 等 */
  type?: string;
  /** 已排考的日期，未排考时为空 */
  date: string;
  time: string;
  location: string;
  seat: string;
  /** 教务尚未安排时间/地点 */
  pending?: boolean;
};

export type CampusEmptyRoom = {
  building: string;
  room: string;
  capacity: number;
  free: string;
};

export type CampusData = {
  student: CampusStudent;
  courses: CampusCourse[];
  grades: CampusGrade[];
  /** 成绩实际所属的学期（本学期未出分时就是上个学期） */
  gradesTerm?: string;
  /** 门户「计划完成情况」里的官方 GPA（优先于本地加权计算） */
  gpa?: number;
  /** 培养方案要求学分 */
  requiredCredits?: number;
  /** 实修学分（门户口径） */
  earnedCredits?: number;
  exams: CampusExam[];
  emptyRooms: CampusEmptyRoom[];
  /** 学期标题，如「2026-2027学年第1学期」 */
  term: string;
  /** 当前教学周 */
  week: number;
  fetchedAt: number;
};

/** 按学分加权的平均绩点 + 总学分 */
export function summarizeGrades(grades: CampusGrade[]) {
  if (grades.length === 0) return { gpa: 0, credits: 0 };
  const credits = grades.reduce((sum, item) => sum + item.credit, 0);
  const weighted = grades.reduce((sum, item) => sum + item.credit * item.gpa, 0);
  return {
    gpa: credits > 0 ? Number((weighted / credits).toFixed(2)) : 0,
    credits: Number(credits.toFixed(1)),
  };
}
