import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Group, Row } from './Group';
import { Sheet } from './Sheet';
import { font, radius, spacing, type Palette } from '../theme';
import { useTheme, useThemedStyles } from '../state/ThemeContext';

/** 详情弹层只需要这些字段，不依赖具体的业务类型 */
export type CourseDetailItem = {
  id: string;
  name: string;
  teacher: string;
  location: string;
  /** 1 = 周一 */
  weekday: number;
  startPeriod?: number;
  endPeriod?: number;
  start: string;
  end: string;
  weeks?: string;
  hours?: number;
  tag?: string;
  accent: string;
  accentSoft: string;
};

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

const weekdayText = (weekday: number) => WEEKDAYS[weekday - 1] ?? '—';

/**
 * 课程详情弹层。
 * 点课表里的任意一节课都会打开，展示节次、时间、周次、教室、教师，
 * 以及同一门课在本学期的其它时段。
 */
export function CourseDetailSheet({
  course,
  courses,
  areaLabel,
  conflicted,
  onClose,
}: {
  course: CourseDetailItem | null;
  /** 用来找「同一门课的其它时段」 */
  courses: CourseDetailItem[];
  areaLabel: string;
  conflicted?: boolean;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const others = course
    ? courses
        .filter(
          (item) =>
            item.name === course.name &&
            !(item.weekday === course.weekday && item.start === course.start && item.end === course.end)
        )
        .filter(
          (item, index, list) =>
            list.findIndex(
              (other) =>
                other.weekday === item.weekday && other.start === item.start && other.end === item.end
            ) === index
        )
        .sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start))
    : [];

  const periods =
    course?.startPeriod && course?.endPeriod
      ? course.startPeriod === course.endPeriod
        ? `第 ${course.startPeriod} 节`
        : `第 ${course.startPeriod}–${course.endPeriod} 节`
      : '';

  return (
    <Sheet visible={Boolean(course)} onClose={onClose} maxHeight="86%">
      {course ? (
        <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={[styles.accentBar, { backgroundColor: course.accent }]} />
              <Text style={styles.title} numberOfLines={2}>
                {course.name}
              </Text>
            </View>
            {course.tag ? (
              <Text style={[styles.tag, { color: course.accent }]}>{course.tag}</Text>
            ) : null}
          </View>

          {conflicted ? (
            <View style={styles.conflictBanner}>
              <Ionicons name="warning" size={14} color="#FFFFFF" />
              <Text style={styles.conflictText}>这门课与当天的其它课程时间冲突</Text>
            </View>
          ) : null}

          <Group title="上课时间">
            <Row icon="calendar-outline" title="星期" value={weekdayText(course.weekday)} />
            <Row
              icon="time-outline"
              title="时间"
              value={`${course.start} – ${course.end}`}
              iconColor={colors.indigo}
              iconBackground="rgba(88,86,214,0.12)"
            />
            <Row
              icon="list-outline"
              title="节次"
              value={periods || '—'}
              iconColor={colors.teal}
              iconBackground="rgba(48,176,199,0.12)"
            />
            <Row
              icon="repeat-outline"
              title="周次"
              value={course.weeks || '—'}
              iconColor={colors.orange}
              iconBackground="rgba(255,149,0,0.12)"
            />
            {course.hours ? (
              <Row
                icon="hourglass-outline"
                title="学时"
                value={`${course.hours} 学时`}
                iconColor={colors.green}
                iconBackground="rgba(52,199,89,0.12)"
              />
            ) : null}
          </Group>

          <Group title="地点与教师">
            <Row
              icon="location-outline"
              title="教室"
              value={course.location || '—'}
              iconColor={colors.red}
              iconBackground="rgba(255,59,48,0.12)"
            />
            <Row
              icon="person-outline"
              title="教师"
              value={course.teacher || '—'}
              iconColor={colors.purple}
              iconBackground="rgba(175,82,222,0.12)"
            />
          </Group>

          {others.length ? (
            <Group title="这门课的其他时段">
              {others.map((item) => (
                <Row
                  key={`${item.weekday}-${item.start}-${item.end}`}
                  icon="ellipsis-horizontal"
                  title={`${weekdayText(item.weekday)} ${item.start} – ${item.end}`}
                  value={item.location || ''}
                  iconColor={colors.gray}
                  iconBackground={colors.fill}
                />
              ))}
            </Group>
          ) : null}

          <Text style={styles.footnote}>时间按「{areaLabel}」作息换算 · 课表来自教务系统同步</Text>
        </ScrollView>
      ) : null}
    </Sheet>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    header: {
      gap: 4,
      marginBottom: spacing.l,
      paddingHorizontal: 2,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    accentBar: {
      width: 4,
      height: 22,
      borderRadius: 2,
    },
    title: {
      flex: 1,
      fontSize: font.title2,
      fontWeight: '700',
      color: colors.label,
      letterSpacing: -0.3,
    },
    tag: {
      fontSize: font.footnote,
      fontWeight: '600',
      marginLeft: 12,
    },
    conflictBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: '#FF3B30',
      borderRadius: radius.tile,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
      marginBottom: spacing.l,
    },
    conflictText: {
      flex: 1,
      fontSize: font.footnote,
      fontWeight: '600',
      color: '#FFFFFF',
    },
    footnote: {
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      textAlign: 'center',
      marginTop: spacing.m,
      marginBottom: spacing.s,
    },
  });
