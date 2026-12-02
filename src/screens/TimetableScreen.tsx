import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Group, Row } from '../components/Group';
import { CourseDetailSheet } from '../components/CourseDetailSheet';
import { HeaderButton, Screen } from '../components/Screen';
import { buildMonthMatrix, buildWeekDays, weekdayOf } from '../data/appData';
import { useCampus } from '../state/CampusContext';
import { useSettings } from '../state/SettingsContext';
import { courseTime, AREA_LABEL } from '../services/periodTimes';
import { courseRunsInWeek, mondayOf, weekNumberOf, weekSpecCache, weekSpecsIntersect } from '../services/termWeeks';
import { font, radius, spacing, type Palette } from '../theme';
import { useTheme, useThemedStyles } from '../state/ThemeContext';

type DisplayCourse = {
  id: string;
  name: string;
  teacher: string;
  location: string;
  /** 1 = 周一 */
  weekday: number;
  start: string;
  end: string;
  tag: string;
  accent: string;
  accentSoft: string;
  weeks?: string;
  hours?: number;
};

const MAX_DOTS = 6;
const MAX_DOTS_MONTH = 5;

function buzz() {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => undefined);
  }
}

function nowMinutes() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

/** 过了这个点，打开课表默认看「明天」（第二天还要上课，先看一眼明天的安排） */
const LATE_HOUR = 22;

/** 默认选中的日期：白天看今天，晚 10 点之后看明天 */
function defaultSelectedDate() {
  const now = new Date();
  if (now.getHours() >= LATE_HOUR) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  }
  return now;
}

const tomorrowOf = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function TimetableScreen() {

  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const campus = useCampus();
  const { periodArea } = useSettings();
  const [selectedDate, setSelectedDate] = useState<Date>(defaultSelectedDate);
  const [monthOpen, setMonthOpen] = useState(false);
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [detail, setDetail] = useState<DisplayCourse | null>(null);
  /** 用户手动点过日期后就不再自动跟随「今天/明天」 */
  const autoFollowRef = useRef(true);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !autoFollowRef.current) return;
      // 回到前台重新判定：过了 22:00 自动切到明天
      setSelectedDate(defaultSelectedDate());
    });
    return () => subscription.remove();
  }, []);

  const weekDays = useMemo(() => buildWeekDays(selectedDate), [selectedDate]);
  const monthMatrix = useMemo(() => buildMonthMatrix(cursor), [cursor]);
  const isToday = sameDay(selectedDate, new Date());
  const isTomorrow = sameDay(selectedDate, tomorrowOf(new Date()));

  /** 课程本身只存小节号，起止时间按当前选择的校区作息换算 */
  const allCourses = useMemo(() => {
    const list = campus.data?.courses;
    if (!list) return undefined;
    return list.map((course) => {
      if (!course.startPeriod || !course.endPeriod) return course;
      return { ...course, ...courseTime(periodArea, course.startPeriod, course.endPeriod) };
    });
  }, [campus.data?.courses, periodArea]);

  /** 以「同步那一刻是第几周」为锚，把任意日期换算成教学周 */
  const termAnchor = useMemo(() => {
    const anchorDate = campus.lastSyncAt ? new Date(campus.lastSyncAt) : new Date();
    return { monday: mondayOf(anchorDate), week: campus.data?.week ?? 0 };
  }, [campus.data?.week, campus.lastSyncAt]);

  const weekOf = (date: Date) => weekNumberOf(date, termAnchor.monday, termAnchor.week);

  /** 课程周次解析结果缓存 */
  const weekCache = useMemo(
    () => weekSpecCache((allCourses ?? []).map((course) => course.weeks)),
    [allCourses]
  );

  const runsOn = (course: DisplayCourse, date: Date) =>
    course.weekday === weekdayOf(date) &&
    courseRunsInWeek(course.weeks, weekOf(date), weekCache);

  /**
   * 当天的课次（已按教学周过滤）。
   * 教务系统会给同一节课按教室拆成多行，这里按「课程名 + 起止时间」合并成一张卡片。
   */
  const dayCourses: DisplayCourse[] = useMemo(() => {
    if (!allCourses?.length) return [];

    const merged = new Map<string, DisplayCourse>();
    for (const course of allCourses) {
      if (!runsOn(course, selectedDate)) continue;
      const key = `${course.name}|${course.start}|${course.end}`;
      const existing = merged.get(key);

      if (!existing) {
        merged.set(key, { ...course });
        continue;
      }

      if (course.location && !existing.location.includes(course.location)) {
        existing.location = existing.location
          ? `${existing.location} / ${course.location}`
          : course.location;
      }
      existing.hours = Math.max(existing.hours ?? 1, course.hours ?? 1);
    }

    return Array.from(merged.values()).sort((a, b) => a.start.localeCompare(b.start));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allCourses, selectedDate, weekCache, termAnchor]);

  /** 某一天要显示的小点颜色（同一门课只画一个点） */
  const dotsFor = (date: Date) => {
    if (!allCourses?.length) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const course of allCourses) {
      if (!runsOn(course, date)) continue;
      if (seen.has(course.name)) continue;
      seen.add(course.name);
      result.push(course.accent);
    }
    return result;
  };

  /**
   * 当天有冲突的课程名：节次重叠 + 周次也有重叠，且不是同一门课。
   * 同一门课在不同教室各排一次（如理论课 + 机房）不算冲突。
   */
  const conflictNames = useMemo(() => {
    const list = (allCourses ?? []).filter((course) => runsOn(course, selectedDate));
    const names = new Set<string>();

    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (a.name === b.name) continue;
        if (!a.startPeriod || !b.startPeriod) continue;
        if (a.startPeriod > b.endPeriod || b.startPeriod > a.endPeriod) continue;
        if (!weekSpecsIntersect(a.weeks, b.weeks, weekCache)) continue;
        names.add(a.name);
        names.add(b.name);
      }
    }
    return names;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allCourses, selectedDate, weekCache, termAnchor]);

  const nextClass = useMemo(() => {
    if (dayCourses.length === 0) return null;

    if (isToday) {
      const minutes = nowMinutes();
      const upcoming = dayCourses.find((course) => {
        const [hour, minute] = course.start.split(':').map(Number);
        return hour * 60 + minute >= minutes;
      });
      if (!upcoming) return null;
      return {
        name: upcoming.name,
        time: `${upcoming.start} - ${upcoming.end}`,
        location: upcoming.location,
        tomorrow: false,
      };
    }

    // 晚 10 点后自动切到明天：直接提示明天第一节课
    if (isTomorrow && new Date().getHours() >= LATE_HOUR) {
      const first = dayCourses[0];
      return {
        name: first.name,
        time: `${first.start} - ${first.end}`,
        location: first.location,
        tomorrow: true,
      };
    }

    return null;
  }, [dayCourses, isToday, isTomorrow]);

  const totalHours = dayCourses.reduce((sum, course) => sum + (course.hours || 1), 0);
  const courseCount = new Set(dayCourses.map((course) => course.name)).size;
  const firstStart = dayCourses.length
    ? dayCourses.reduce((min, course) => (course.start < min ? course.start : min), '23:59')
    : '—';

  const shiftMonth = (delta: number) => {
    setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));
    buzz();
  };

  return (
    <Screen
      title="课表"
      subtitle={
        campus.data
          ? campus.data.term
          : campus.isLoggedIn
          ? '数据已同步'
          : '登录教务系统后自动同步'
      }
      headerRight={
        <HeaderButton
          accessibilityLabel={monthOpen ? '收起月历' : '展开月历'}
          onPress={() => {
            setCursor(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
            setMonthOpen((prev) => !prev);
            buzz();
          }}
        >
          <Ionicons
            name={monthOpen ? 'calendar' : 'calendar-outline'}
            size={17}
            color={colors.blue}
          />
        </HeaderButton>
      }
    >
      {/* 本周日期条 */}
      {!monthOpen ? (
        <View style={styles.weekCard}>
          <View style={styles.weekHeader}>
            <Text style={styles.weekTitle}>
              {campus.data ? `第 ${weekOf(selectedDate)} 周` : '本周'}
            </Text>
            <Text style={styles.weekMeta}>
              {campus.data ? `${AREA_LABEL[periodArea]}作息` : '长安大学'}
            </Text>
          </View>
          <View style={styles.weekStrip}>
            {weekDays.map((day, index) => {
              const active = sameDay(day.full, selectedDate);
              /** 「今天」常驻标记：选到别的日子时它仍然显示，别被点掉 */
              const today = !active && sameDay(day.full, new Date());
              const dots = dotsFor(day.full);
              return (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={`周${day.weekday} ${day.date} 日，${dots.length} 门课${
                    today ? '，今天' : ''
                  }`}
                  onPress={() => {
                    autoFollowRef.current = false;
                    setSelectedDate(day.full);
                    buzz();
                  }}
                  style={styles.dayItem}
                >
                  <Text style={[styles.dayWeek, active && styles.dayWeekActive]}>{day.weekday}</Text>
                  <View
                    style={[
                      styles.dayCircle,
                      today && styles.dayCircleToday,
                      active && styles.dayCircleActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayDate,
                        today && styles.dayDateToday,
                        active && styles.dayDateActive,
                      ]}
                    >
                      {day.date}
                    </Text>
                  </View>
                  <View style={styles.dots}>
                    {dots.slice(0, MAX_DOTS).map((color, dotIndex) => (
                      <View key={dotIndex} style={[styles.dot, { backgroundColor: color }]} />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
        /* 月视图：可上下滚动 */
        <View style={styles.monthCard}>
          <View style={styles.monthHeader}>
            <Pressable onPress={() => shiftMonth(-1)} hitSlop={8} style={styles.monthArrow}>
              <Ionicons name="chevron-back" size={16} color={colors.blue} />
            </Pressable>
            <Text style={styles.monthTitle}>
              {cursor.getFullYear()} 年 {cursor.getMonth() + 1} 月
            </Text>
            <Pressable onPress={() => shiftMonth(1)} hitSlop={8} style={styles.monthArrow}>
              <Ionicons name="chevron-forward" size={16} color={colors.blue} />
            </Pressable>
          </View>

          <View style={styles.monthWeekRow}>
            <View style={styles.monthWeekNoSpacer} />
            {['一', '二', '三', '四', '五', '六', '日'].map((label) => (
              <Text key={label} style={styles.monthWeekLabel}>
                {label}
              </Text>
            ))}
          </View>

          <ScrollView style={styles.monthScroll} showsVerticalScrollIndicator={false}>
            {monthMatrix.map((week, weekIndex) => (
              <View key={weekIndex} style={styles.monthRow}>
                <Text style={styles.monthWeekNo}>
                  {campus.data ? `周${weekOf(week[0].full)}` : '周—'}
                </Text>
                {week.map((day) => {
                  const selected = sameDay(day.full, selectedDate);
                  const today = !selected && sameDay(day.full, new Date());
                  const dots = dotsFor(day.full);
                  return (
                    <Pressable
                      key={day.full.toISOString()}
                      accessibilityRole="button"
                      accessibilityLabel={`${day.full.getMonth() + 1}月${day.date}日，${dots.length} 门课${
                        today ? '，今天' : ''
                      }`}
                      onPress={() => {
                        autoFollowRef.current = false;
                        setSelectedDate(day.full);
                        setCursor(new Date(day.full.getFullYear(), day.full.getMonth(), 1));
                        setMonthOpen(false);
                        buzz();
                      }}
                      style={styles.monthCell}
                    >
                      <View
                        style={[
                          styles.monthDayCircle,
                          today && styles.monthDayCircleToday,
                          selected && styles.monthDayCircleActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.monthDate,
                            !day.inMonth && styles.monthDateMuted,
                            today && styles.monthDateToday,
                            selected && styles.monthDateSelected,
                          ]}
                        >
                          {day.date}
                        </Text>
                      </View>
                      <View style={styles.dots}>
                        {dots.slice(0, MAX_DOTS_MONTH).map((color, dotIndex) => (
                          <View
                            key={dotIndex}
                            style={[styles.dotSmall, { backgroundColor: color }]}
                          />
                        ))}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>

          <Text style={styles.monthHint}>点任意一天查看当天课程 · 再点右上角收起</Text>
        </View>
      )}

      {/* 下一节课 */}
      {nextClass ? (
        <View style={styles.nextCard}>
          <View style={styles.nextTop}>
            <Text style={styles.nextLabel}>
              {nextClass.tomorrow ? '明天第一节课' : '下一节课'}
            </Text>
          </View>
          <Text style={styles.nextName}>{nextClass.name}</Text>
          <View style={styles.nextMeta}>
            <Ionicons name="time-outline" size={13} color={colors.secondaryLabel} />
            <Text style={styles.nextMetaText}>{nextClass.time}</Text>
            <Ionicons
              name="location-outline"
              size={13}
              color={colors.secondaryLabel}
              style={styles.nextMetaGap}
            />
            <Text style={styles.nextMetaText}>{nextClass.location}</Text>
          </View>
        </View>
      ) : null}

      {/* 当日课程 */}
      {dayCourses.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Ionicons
              name={campus.isLoggedIn ? 'cafe-outline' : 'calendar-outline'}
              size={26}
              color={colors.blue}
            />
          </View>
          <Text style={styles.emptyTitle}>
            {campus.isLoggedIn
              ? isTomorrow
                ? '明天没有课'
                : '这一天没有课'
              : '还没有课表数据'}
          </Text>
          <Text style={styles.emptyText}>
            {campus.isLoggedIn
              ? '可以安排自习，或者去「小工具」看看。'
              : '登录信息门户后，课表会在上午、下午首次打开 App 时自动更新。'}
          </Text>
          {!campus.isLoggedIn ? (
            <Pressable
              accessibilityRole="button"
              onPress={campus.openSheet}
              style={({ pressed }) => [styles.emptyButton, pressed && styles.pressed]}
            >
              <Text style={styles.emptyButtonText}>登录教务系统</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              {isToday
                ? '今日课程'
                : isTomorrow
                  ? `明日课程（${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日 周${
                      weekDays.find((day) => sameDay(day.full, selectedDate))?.weekday ?? ''
                    }）`
                  : `${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日 周${
                      weekDays.find((day) => sameDay(day.full, selectedDate))?.weekday ?? ''
                    }`}
            </Text>
            <Text style={styles.sectionMeta}>
              {courseCount} 门 · {totalHours} 学时
            </Text>
          </View>

          {dayCourses.map((course) => {
            const conflicted = conflictNames.has(course.name);
            return (
            <View key={course.id} style={styles.courseRow}>
              <View style={styles.timeCol}>
                <Text style={styles.timeStart}>{course.start}</Text>
                <Text style={styles.timeEnd}>{course.end}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${course.name}，${course.start} 至 ${course.end}，${course.location}${
                  conflicted ? '，与其它课程时间冲突' : ''
                }`}
                onPress={() => {
                  buzz();
                  setDetail(course);
                }}
                style={({ pressed }) => [
                  styles.courseCard,
                  { backgroundColor: course.accentSoft, borderLeftColor: course.accent },
                  conflicted && styles.courseCardConflicted,
                  pressed && styles.courseCardPressed,
                ]}
              >
                <View style={styles.courseTop}>
                  <Text style={styles.courseName} numberOfLines={1}>
                    {course.name}
                  </Text>
                  {course.tag ? (
                    <Text style={[styles.courseTag, { color: course.accent }]}>{course.tag}</Text>
                  ) : null}
                </View>
                <View style={styles.courseMeta}>
                  <Ionicons name="location-outline" size={12} color={colors.secondaryLabel} />
                  <Text style={styles.courseMetaText} numberOfLines={1}>
                    {course.location}
                  </Text>
                  {course.teacher ? (
                    <>
                      <Ionicons
                        name="person-outline"
                        size={12}
                        color={colors.secondaryLabel}
                        style={styles.courseMetaGap}
                      />
                      <Text style={styles.courseMetaText}>{course.teacher}</Text>
                    </>
                  ) : null}
                </View>
                {course.weeks ? (
                  <View style={styles.courseMeta}>
                    <Ionicons name="repeat-outline" size={12} color={colors.secondaryLabel} />
                    <Text style={styles.courseMetaText}>{course.weeks}</Text>
                  </View>
                ) : null}
                {conflicted ? (
                  <View style={styles.conflictBadge}>
                    <Ionicons name="warning" size={10} color="#FFFFFF" />
                    <Text style={styles.conflictText}>课程冲突</Text>
                  </View>
                ) : null}
              </Pressable>
            </View>
            );
          })}
        </>
      )}

      <Group
        title={isToday ? '今日概览' : isTomorrow ? '明日概览' : '当天概览'}
        style={styles.overviewGroup}
      >
        <Row
          icon="book-outline"
          title="课程数量"
          value={dayCourses.length ? `${courseCount} 门` : '—'}
          iconColor={colors.blue}
          iconBackground={colors.blueSoft}
        />
        <Row
          icon="time-outline"
          title="上课学时"
          value={dayCourses.length ? `${totalHours} 学时` : '—'}
          iconColor={colors.indigo}
          iconBackground="rgba(88,86,214,0.12)"
        />
        <Row
          icon="sunny-outline"
          title="最早一节课"
          value={firstStart}
          iconColor={colors.orange}
          iconBackground="rgba(255,149,0,0.12)"
        />
      </Group>

      <Text style={styles.footnote}>
        {campus.isLoggedIn
          ? '课表来自教务系统同步，如有临时调整请以教务通知为准。'
          : '同步后课表会保存在本机，离线也能查看。'}
      </Text>

      <CourseDetailSheet
        course={detail}
        courses={allCourses ?? []}
        areaLabel={AREA_LABEL[periodArea]}
        conflicted={detail ? conflictNames.has(detail.name) : false}
        onClose={() => setDetail(null)}
      />
    </Screen>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    weekCard: {
      backgroundColor: colors.card,
      borderRadius: radius.card,
      padding: spacing.l,
      marginBottom: spacing.l,
    },
    weekHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
    },
    weekTitle: {
      fontSize: font.headline,
      fontWeight: '600',
      color: colors.label,
    },
    weekMeta: {
      fontSize: font.caption,
      color: colors.secondaryLabel,
    },
    weekStrip: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    dayItem: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.x,
    },
    dayWeek: {
      fontSize: font.caption,
      color: colors.secondaryLabel,
      marginBottom: 6,
    },
    dayWeekActive: {
      color: colors.blue,
      fontWeight: '600',
    },
    dayCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCircleActive: {
      backgroundColor: colors.blue,
    },
    /** 今天：白底蓝字 + 蓝色描边（卡片本身是白底，光靠白底看不出来） */
    dayCircleToday: {
      backgroundColor: '#FFFFFF',
      borderWidth: 1.5,
      borderColor: colors.blue,
    },
    dayDate: {
      fontSize: font.subhead,
      color: colors.label,
      fontWeight: '500',
    },
    dayDateActive: {
      color: '#FFFFFF',
      fontWeight: '600',
    },
    dayDateToday: {
      color: colors.blue,
      fontWeight: '600',
    },
    dots: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      height: 8,
      marginTop: 4,
    },
    dot: {
      width: 4,
      height: 4,
      borderRadius: 2,
    },
    dotSmall: {
      width: 3,
      height: 3,
      borderRadius: 1.5,
    },
    monthCard: {
      backgroundColor: colors.card,
      borderRadius: radius.card,
      paddingHorizontal: spacing.m,
      paddingTop: spacing.l,
      paddingBottom: spacing.s,
      marginBottom: spacing.l,
    },
    monthHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
      paddingHorizontal: spacing.s,
    },
    monthArrow: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.fill,
    },
    monthTitle: {
      fontSize: font.headline,
      fontWeight: '600',
      color: colors.label,
    },
    monthWeekRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.x,
    },
    monthWeekNoSpacer: {
      width: 30,
    },
    monthWeekNo: {
      width: 30,
      fontSize: font.caption - 1,
      color: colors.tertiaryLabel,
      textAlign: 'left',
    },
    monthWeekLabel: {
      flex: 1,
      textAlign: 'center',
      fontSize: font.caption,
      color: colors.secondaryLabel,
    },
    monthScroll: {
      maxHeight: 300,
    },
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    monthCell: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 5,
    },
    monthDayCircle: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    monthDayCircleActive: {
      backgroundColor: colors.blue,
    },
    monthDayCircleToday: {
      backgroundColor: '#FFFFFF',
      borderWidth: 1.5,
      borderColor: colors.blue,
    },
    monthDate: {
      fontSize: font.footnote,
      color: colors.label,
    },
    monthDateMuted: {
      color: colors.tertiaryLabel,
    },
    monthDateSelected: {
      color: '#FFFFFF',
      fontWeight: '600',
    },
    monthDateToday: {
      color: colors.blue,
      fontWeight: '600',
    },
    monthHint: {
      marginTop: spacing.s,
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      textAlign: 'center',
    },
    nextCard: {
      backgroundColor: 'rgba(0,122,255,0.1)',
      borderRadius: radius.card,
      padding: spacing.l,
      marginBottom: spacing.xxl,
    },
    nextTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    nextLabel: {
      fontSize: font.caption,
      color: colors.blue,
      fontWeight: '600',
      letterSpacing: 0.3,
    },
    nextName: {
      fontSize: font.title2,
      fontWeight: '700',
      color: colors.label,
      marginTop: spacing.s,
      letterSpacing: -0.3,
    },
    nextMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: spacing.s,
      gap: 4,
    },
    nextMetaText: {
      fontSize: font.caption,
      color: colors.secondaryLabel,
    },
    nextMetaGap: {
      marginLeft: spacing.m,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
    },
    sectionTitle: {
      fontSize: font.footnote,
      color: colors.secondaryLabel,
    },
    sectionMeta: {
      fontSize: font.caption,
      color: colors.tertiaryLabel,
    },
    emptyCard: {
      backgroundColor: colors.card,
      borderRadius: radius.card,
      paddingVertical: spacing.xxl,
      paddingHorizontal: spacing.xl,
      alignItems: 'center',
      marginBottom: spacing.l,
    },
    emptyIcon: {
      width: 52,
      height: 52,
      borderRadius: 18,
      backgroundColor: colors.blueSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    emptyTitle: {
      fontSize: font.headline,
      fontWeight: '600',
      color: colors.label,
    },
    emptyText: {
      marginTop: 6,
      fontSize: font.footnote,
      lineHeight: 19,
      color: colors.secondaryLabel,
      textAlign: 'center',
    },
    emptyButton: {
      marginTop: spacing.l,
      height: 40,
      paddingHorizontal: spacing.xxl,
      borderRadius: radius.pill,
      backgroundColor: colors.blue,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyButtonText: {
      color: '#FFFFFF',
      fontSize: font.subhead,
      fontWeight: '600',
    },
    pressed: {
      opacity: 0.6,
    },
    courseRow: {
      flexDirection: 'row',
      marginBottom: spacing.m,
    },
    timeCol: {
      width: 52,
      alignItems: 'flex-end',
      paddingTop: spacing.s,
      marginRight: spacing.m,
    },
    timeStart: {
      fontSize: font.caption + 0.5,
      fontWeight: '600',
      color: colors.label,
    },
    timeEnd: {
      fontSize: 11,
      color: colors.tertiaryLabel,
      marginTop: 2,
    },
    courseCard: {
      flex: 1,
      borderRadius: radius.tile,
      borderLeftWidth: 3,
      paddingVertical: spacing.m,
      paddingHorizontal: spacing.m,
    },
    courseCardConflicted: {
      borderWidth: 1,
      borderColor: '#FF3B30',
      borderLeftWidth: 3,
    },
    /** 右下角的冲突角标 */
    conflictBadge: {
      alignSelf: 'flex-end',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      marginTop: 6,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: radius.pill,
      backgroundColor: '#FF3B30',
    },
    conflictText: {
      fontSize: 10,
      fontWeight: '700',
      color: '#FFFFFF',
      letterSpacing: 0.2,
    },
    courseCardPressed: {
      opacity: 0.72,
    },
    courseTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    courseName: {
      flex: 1,
      fontSize: font.headline - 1,
      fontWeight: '600',
      color: colors.label,
      letterSpacing: -0.2,
    },
    courseTag: {
      fontSize: 11,
      fontWeight: '600',
    },
    courseMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
      gap: 3,
    },
    courseMetaText: {
      fontSize: font.caption - 0.5,
      color: colors.secondaryLabel,
    },
    courseMetaGap: {
      marginLeft: spacing.m,
    },
    overviewGroup: {
      marginTop: spacing.l,
    },
    footnote: {
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      textAlign: 'center',
      marginTop: -spacing.m,
    },
  });
