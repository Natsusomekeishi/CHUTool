import { Ionicons } from '@expo/vector-icons';

import { colors } from '../theme';

export type Tool = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  background: string;
  badge?: string;
};

export type ToolSection = {
  title: string;
  items: Tool[];
};
export type WeekDay = {
  /** 一 / 二 / … / 日 */
  weekday: string;
  /** 当月日期数字 */
  date: string;
  isToday: boolean;
  /** 完整日期，用于比较与月份切换 */
  full: Date;
  /** 是否属于当前月（月视图用） */
  inMonth?: boolean;
};

const WEEKDAY_TEXT = ['一', '二', '三', '四', '五', '六', '日'];

const startOfWeek = (base: Date) => {
  const monday = new Date(base);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((base.getDay() + 6) % 7));
  return monday;
};

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** 按真实日期生成本周 7 天（周一为起点） */
export function buildWeekDays(base: Date = new Date()): WeekDay[] {
  const monday = startOfWeek(base);
  const today = new Date();

  return WEEKDAY_TEXT.map((weekday, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return {
      weekday,
      date: String(day.getDate()),
      isToday: isSameDay(day, today),
      full: day,
    };
  });
}

/** 生成某个月的 6×7 日期矩阵（周一开头） */
export function buildMonthMatrix(cursor: Date): WeekDay[][] {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = startOfWeek(first);
  const today = new Date();
  const weeks: WeekDay[][] = [];

  for (let week = 0; week < 6; week += 1) {
    const row: WeekDay[] = [];
    for (let day = 0; day < 7; day += 1) {
      const current = new Date(start);
      current.setDate(start.getDate() + week * 7 + day);
      row.push({
        weekday: WEEKDAY_TEXT[day],
        date: String(current.getDate()),
        isToday: isSameDay(current, today),
        full: current,
        inMonth: current.getMonth() === first.getMonth(),
      });
    }
    weeks.push(row);
  }

  return weeks;
}

/** 周一为 1 的星期序号 */
export function weekdayOf(date: Date) {
  return ((date.getDay() + 6) % 7) + 1;
}

/** 今天的下标（0 = 周一） */
export function todayIndex(base: Date = new Date()) {
  return (base.getDay() + 6) % 7;
}

/** 图标配色轮换，让一长排图标不至于全部同色 */
const CHANNEL_PALETTE: { color: string; background: string }[] = [
  { color: colors.blue, background: colors.blueSoft },
  { color: colors.orange, background: 'rgba(255,149,0,0.12)' },
  { color: colors.green, background: 'rgba(52,199,89,0.12)' },
  { color: colors.purple, background: 'rgba(175,82,222,0.12)' },
  { color: colors.teal, background: 'rgba(48,176,199,0.12)' },
  { color: colors.indigo, background: 'rgba(88,86,214,0.12)' },
  { color: colors.pink, background: 'rgba(255,45,85,0.12)' },
  { color: colors.red, background: 'rgba(255,59,48,0.12)' },
];

/** 长安大学 QQ 频道的各个板块（顺序即界面顺序） */
const QQ_CHANNELS: { label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: '长安之声', icon: 'megaphone-outline' },
  { label: '随手拍', icon: 'camera-outline' },
  { label: '长安鹊桥', icon: 'heart-outline' },
  { label: '往年真题', icon: 'reader-outline' },
  { label: '学习交流', icon: 'chatbubbles-outline' },
  { label: '失物招领', icon: 'search-outline' },
  { label: '实习就业', icon: 'briefcase-outline' },
  { label: '考研保研', icon: 'school-outline' },
  { label: '考公考编', icon: 'ribbon-outline' },
  { label: '留学交换', icon: 'airplane-outline' },
  { label: '拼车组局', icon: 'car-outline' },
  { label: '避雷曝光', icon: 'warning-outline' },
  { label: '诈骗揭露', icon: 'shield-outline' },
  { label: '渭水求购', icon: 'cart-outline' },
  { label: '渭水出售', icon: 'pricetag-outline' },
  { label: '南校区二手', icon: 'bag-handle-outline' },
  { label: '租房转租', icon: 'home-outline' },
  { label: '美食分享', icon: 'restaurant-outline' },
  { label: '食堂反馈', icon: 'fast-food-outline' },
  { label: '社团组织', icon: 'people-outline' },
  { label: '选课咨询', icon: 'list-outline' },
  { label: '转专业', icon: 'swap-horizontal-outline' },
  { label: '跑腿代取', icon: 'bicycle-outline' },
  { label: '新生攻略', icon: 'compass-outline' },
  { label: '游戏交流', icon: 'game-controller-outline' },
];

export const QQ_CHANNEL_SECTION: ToolSection = {
  title: 'QQ频道',
  items: QQ_CHANNELS.map((channel, index) => {
    const palette = CHANNEL_PALETTE[index % CHANNEL_PALETTE.length];
    return {
      key: `qq-${index}`,
      label: channel.label,
      icon: channel.icon,
      color: palette.color,
      background: palette.background,
    };
  }),
};

export const QUICK_TOOLS: Tool[] = [
  {
    key: 'card',
    label: '校园卡',
    icon: 'card-outline',
    color: colors.green,
    background: 'rgba(52,199,89,0.12)',
  },
  {
    key: 'score',
    label: '查成绩',
    icon: 'stats-chart-outline',
    color: colors.orange,
    background: 'rgba(255,149,0,0.12)',
  },
  {
    key: 'calendar',
    label: '校历',
    icon: 'calendar-outline',
    color: colors.purple,
    background: 'rgba(175,82,222,0.12)',
  },
];

export const TOOL_SECTIONS: ToolSection[] = [
  {
    title: '学习助手',
    items: [
      {
        key: 'gpa',
        label: 'GPA',
        icon: 'calculator-outline',
        color: colors.purple,
        background: 'rgba(175,82,222,0.12)',
      },
      {
        key: 'exam',
        label: '考试安排',
        icon: 'document-text-outline',
        color: colors.orange,
        background: 'rgba(255,149,0,0.12)',
      },
      {
        key: 'empty-room',
        label: '空教室',
        icon: 'map-outline',
        color: colors.blue,
        background: colors.blueSoft,
        badge: '新',
      },
      {
        key: 'notice',
        label: '学校通知',
        icon: 'megaphone-outline',
        color: colors.red,
        background: 'rgba(255,59,48,0.12)',
        badge: '新',
      },
    ],
  },
  {
    title: '校园生活',
    items: [
      {
        key: 'network',
        label: '校园网',
        icon: 'wifi-outline',
        color: colors.blue,
        background: colors.blueSoft,
      },
      {
        key: 'charger',
        label: '充电桩',
        icon: 'flash-outline',
        color: colors.green,
        background: 'rgba(52,199,89,0.12)',
      },
      {
        key: 'map',
        label: '校园地图',
        icon: 'navigate-outline',
        color: colors.teal,
        background: 'rgba(48,176,199,0.12)',
      },
    ],
  },
  QQ_CHANNEL_SECTION,
  {
    title: '服务大厅',
    items: [
      {
        key: 'repair',
        label: '一键报修',
        icon: 'construct-outline',
        color: colors.orange,
        background: 'rgba(255,149,0,0.12)',
      },
      {
        key: 'phone',
        label: '常用电话',
        icon: 'call-outline',
        color: colors.green,
        background: 'rgba(52,199,89,0.12)',
      },
      {
        key: 'feedback',
        label: '意见反馈',
        icon: 'chatbubble-ellipses-outline',
        color: colors.blue,
        background: colors.blueSoft,
      },
      {
        key: 'help',
        label: '帮助中心',
        icon: 'help-circle-outline',
        color: colors.gray,
        background: colors.fill,
      },
    ],
  },
];
