import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Sheet } from './Sheet';
import { mondayOf, weekNumberOf } from '../services/termWeeks';
import { useTheme, useThemedStyles } from '../state/ThemeContext';
import { font, hairline, radius, spacing, type Palette } from '../theme';

const WEEK_LABELS = ['一', '二', '三', '四', '五', '六', '日'];
const DAY_MS = 24 * 60 * 60 * 1000;

/** `2026-10-29` → 本地零点的 Date */
function parseYmd(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

const pad = (value: number) => String(value).padStart(2, '0');
const ymdOf = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * 选日期（真日历，而不是几个固定选项）。
 *
 * 空闲教室只能按「教学周 + 星期」查，所以格子上除了日号还标了教学周，
 * 超出 1~20 周的日期直接置灰不可点。
 */
export function DayPickerSheet({
  visible,
  value,
  anchorMonday,
  anchorWeek,
  onSelect,
  onClose,
}: {
  visible: boolean;
  /** 当前选中的 `yyyy-MM-dd` */
  value: string;
  /** 教学周锚点：以「同步那天是第几周」推算任意日期的周次 */
  anchorMonday: Date;
  anchorWeek: number;
  onSelect: (next: string) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const today = useMemo(() => new Date(), []);
  const selected = useMemo(() => parseYmd(value), [value]);
  const [cursor, setCursor] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));

  const weekOf = (date: Date) => weekNumberOf(date, anchorMonday, anchorWeek);
  /** 还没同步时不知道教学周，就不做限制，全部可选 */
  const inTerm = (date: Date) => {
    if (!anchorWeek) return true;
    const week = weekOf(date);
    return week >= 1 && week <= 20;
  };

  /** 6 行 × 7 列，周一起始 */
  const matrix = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = mondayOf(first);
    return Array.from({ length: 6 }, (_, row) =>
      Array.from({ length: 7 }, (_, col) => {
        const date = new Date(start.getTime() + (row * 7 + col) * DAY_MS);
        return {
          date,
          inMonth: date.getMonth() === cursor.getMonth(),
          inTerm: inTerm(date),
        };
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, anchorMonday, anchorWeek]);

  const shiftMonth = (delta: number) =>
    setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));

  const submit = (date: Date) => {
    setCursor(new Date(date.getFullYear(), date.getMonth(), 1));
    onSelect(ymdOf(date));
    onClose();
  };

  /** 取消时把光标停在当前选中的月份，下次打开不会跳回旧月份 */
  const close = () => {
    setCursor(new Date(selected.getFullYear(), selected.getMonth(), 1));
    onClose();
  };

  const selectedWeek = weekOf(selected);

  return (
    <Sheet visible={visible} title="选择日期" onClose={close} maxWidth={420}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="上个月"
          hitSlop={10}
          onPress={() => shiftMonth(-1)}
          style={styles.arrow}
        >
          <Ionicons name="chevron-back" size={16} color={colors.blue} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.monthTitle}>
            {cursor.getFullYear()} 年 {cursor.getMonth() + 1} 月
          </Text>
          <Text style={styles.monthSub}>
            {anchorWeek ? `所选日期是第 ${selectedWeek} 教学周` : '同步后才知道教学周'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="下个月"
          hitSlop={10}
          onPress={() => shiftMonth(1)}
          style={styles.arrow}
        >
          <Ionicons name="chevron-forward" size={16} color={colors.blue} />
        </Pressable>
      </View>

      <View style={styles.weekRow}>
        {WEEK_LABELS.map((label) => (
          <Text key={label} style={styles.weekLabel}>
            {label}
          </Text>
        ))}
      </View>

      {matrix.map((week, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {week.map((cell) => {
            const active = sameDay(cell.date, selected);
            const isToday = sameDay(cell.date, today);
            const disabled = !cell.inTerm;
            return (
              <Pressable
                key={cell.date.getTime()}
                accessibilityRole="button"
                accessibilityLabel={`${cell.date.getMonth() + 1} 月 ${cell.date.getDate()} 日${
                  cell.inTerm ? (anchorWeek ? `，第 ${weekOf(cell.date)} 教学周` : '') : '，非教学周'
                }`}
                accessibilityState={{ selected: active, disabled }}
                disabled={disabled}
                onPress={() => submit(cell.date)}
                style={styles.cell}
              >
                <View style={[styles.dayCircle, active && styles.dayCircleActive]}>
                  <Text
                    style={[
                      styles.dayText,
                      !cell.inMonth && styles.dayTextMuted,
                      disabled && styles.dayTextDisabled,
                      active && styles.dayTextActive,
                    ]}
                  >
                    {cell.date.getDate()}
                  </Text>
                </View>
                {isToday && !active ? <View style={styles.todayDot} /> : null}
              </Pressable>
            );
          })}
        </View>
      ))}

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          onPress={() => submit(today)}
          style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}
        >
          <Text style={styles.todayText}>回到今天</Text>
        </Pressable>
        <Text style={styles.footerHint}>
          {anchorWeek ? '只能选教学周内的日期（第 1–20 周）' : '同步一次教务数据后才知道教学周'}
        </Text>
      </View>
    </Sheet>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.m,
      paddingBottom: spacing.m,
    },
    headerText: {
      flex: 1,
      alignItems: 'center',
      gap: 2,
    },
    arrow: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.fill,
    },
    monthTitle: {
      fontSize: font.headline,
      fontWeight: '600',
      color: colors.label,
    },
    monthSub: {
      fontSize: font.caption,
      color: colors.secondaryLabel,
    },
    weekRow: {
      flexDirection: 'row',
      paddingBottom: spacing.x,
    },
    weekLabel: {
      flex: 1,
      textAlign: 'center',
      fontSize: font.caption,
      fontWeight: '500',
      color: colors.tertiaryLabel,
    },
    row: {
      flexDirection: 'row',
    },
    cell: {
      flex: 1,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCircle: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCircleActive: {
      backgroundColor: colors.blue,
    },
    dayText: {
      fontSize: font.subhead,
      color: colors.label,
      fontVariant: ['tabular-nums'],
    },
    dayTextMuted: {
      color: colors.tertiaryLabel,
    },
    dayTextDisabled: {
      color: colors.tertiaryLabel,
      opacity: 0.4,
    },
    dayTextActive: {
      color: '#FFFFFF',
      fontWeight: '600',
    },
    todayDot: {
      position: 'absolute',
      bottom: 5,
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.blue,
    },
    footer: {
      alignItems: 'center',
      gap: spacing.s,
      paddingTop: spacing.m,
      marginTop: spacing.s,
      borderTopWidth: hairline,
      borderTopColor: colors.separator,
    },
    todayButton: {
      height: 40,
      paddingHorizontal: spacing.xl,
      borderRadius: radius.pill,
      backgroundColor: colors.blueSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    todayText: {
      fontSize: font.footnote,
      fontWeight: '600',
      color: colors.blue,
    },
    footerHint: {
      fontSize: font.caption - 1,
      color: colors.tertiaryLabel,
    },
    pressed: {
      opacity: 0.6,
    },
  });
