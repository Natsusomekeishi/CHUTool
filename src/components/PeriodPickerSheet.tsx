import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Sheet } from './Sheet';
import { useThemedStyles } from '../state/ThemeContext';
import { font, radius, spacing, type Palette } from '../theme';

/** 一天最多 11 小节（与课表一致） */
export const ALL_PERIODS = Array.from({ length: 11 }, (_, index) => index + 1);

/** 把选中的小节合并成「第 1-4 节」「第 1-2、5-6 节」这样的文案 */
export function formatPeriods(periods: number[]) {
  if (!periods.length) return '未选择';
  const text = toPeriodSegments(periods)
    .map((segment) =>
      segment.begin === segment.end ? `${segment.begin}` : `${segment.begin}-${segment.end}`
    )
    .join('、');
  return `第 ${text} 节`;
}

/** 把选中的小节切成「连续段」，接口只接受一个起止区间，多选时按段分别查 */
export function toPeriodSegments(periods: number[]) {
  const sorted = [...periods].sort((a, b) => a - b);
  const segments: { begin: number; end: number }[] = [];
  for (const period of sorted) {
    const last = segments[segments.length - 1];
    if (last && period === last.end + 1) last.end = period;
    else segments.push({ begin: period, end: period });
  }
  return segments;
}

const PRESETS = [
  { label: '上午 1-4', periods: [1, 2, 3, 4] },
  { label: '下午 5-8', periods: [5, 6, 7, 8] },
  { label: '晚上 9-11', periods: [9, 10, 11] },
];

/**
 * 多选节次。
 *
 * 教务的空闲教室接口只接受「起止小节」一个区间，所以这里允许任意组合，
 * 查询时再按连续段拆成多次请求（见 `toPeriodSegments`）。
 */
export function PeriodPickerSheet({
  visible,
  value,
  onDone,
  onClose,
}: {
  visible: boolean;
  value: number[];
  onDone: (next: number[]) => void;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const [draft, setDraft] = useState<number[]>(value);

  /** 取消/关闭时回滚到外部当前值，下次打开就是最新的选择 */
  const cancel = () => {
    setDraft(value);
    onClose();
  };

  const toggle = (period: number) => {
    setDraft((prev) =>
      prev.includes(period) ? prev.filter((item) => item !== period) : [...prev, period]
    );
  };

  const applyPreset = (periods: number[]) => {
    const everyChosen = periods.every((period) => draft.includes(period));
    setDraft((prev) =>
      everyChosen
        ? prev.filter((period) => !periods.includes(period))
        : [...new Set([...prev, ...periods])].sort((a, b) => a - b)
    );
  };

  return (
    <Sheet visible={visible} title="选择节次" onClose={cancel} maxWidth={420}>
      <Text style={styles.hint}>可以多选；不相邻的节次会按段分别查询后合并结果。</Text>

      <View style={styles.presetRow}>
        {PRESETS.map((preset) => {
          const active = preset.periods.every((period) => draft.includes(period));
          return (
            <Pressable
              key={preset.label}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => applyPreset(preset.periods)}
              style={({ pressed }) => [
                styles.preset,
                active && styles.presetActive,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.presetText, active && styles.presetTextActive]}>
                {preset.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.grid}>
        {ALL_PERIODS.map((period) => {
          const active = draft.includes(period);
          return (
            <Pressable
              key={period}
              accessibilityRole="button"
              accessibilityLabel={`第 ${period} 节`}
              accessibilityState={{ selected: active }}
              onPress={() => toggle(period)}
              style={({ pressed }) => [
                styles.cell,
                active && styles.cellActive,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.cellText, active && styles.cellTextActive]}>{period}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.summaryRow}>
        <Text style={styles.summary}>{formatPeriods(draft)}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setDraft([])}
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
        >
          <Text style={styles.clearText}>清空</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={!draft.length}
        onPress={() => {
          onDone([...draft].sort((a, b) => a - b));
          onClose();
        }}
        style={({ pressed }) => [
          styles.done,
          !draft.length && styles.doneDisabled,
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.doneText}>完成</Text>
      </Pressable>
    </Sheet>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    hint: {
      fontSize: font.caption,
      lineHeight: 17,
      color: colors.secondaryLabel,
      marginBottom: spacing.m,
    },
    presetRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.l,
    },
    preset: {
      flex: 1,
      height: 34,
      borderRadius: radius.pill,
      backgroundColor: colors.fill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    presetActive: {
      backgroundColor: colors.blueSoft,
    },
    presetText: {
      fontSize: font.caption,
      fontWeight: '500',
      color: colors.secondaryLabel,
    },
    presetTextActive: {
      color: colors.blue,
      fontWeight: '600',
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    cell: {
      width: '14%',
      height: 46,
      borderRadius: radius.tile,
      backgroundColor: colors.fill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cellActive: {
      backgroundColor: colors.blue,
    },
    cellText: {
      fontSize: font.body,
      fontWeight: '500',
      color: colors.label,
      fontVariant: ['tabular-nums'],
    },
    cellTextActive: {
      color: '#FFFFFF',
      fontWeight: '600',
    },
    summaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.m,
      paddingVertical: spacing.l,
    },
    summary: {
      flex: 1,
      fontSize: font.footnote,
      color: colors.secondaryLabel,
    },
    clear: {
      paddingHorizontal: spacing.m,
      paddingVertical: 4,
    },
    clearText: {
      fontSize: font.caption,
      fontWeight: '500',
      color: colors.red,
    },
    done: {
      height: 50,
      borderRadius: radius.tile,
      backgroundColor: colors.blue,
      alignItems: 'center',
      justifyContent: 'center',
    },
    doneDisabled: {
      opacity: 0.4,
    },
    doneText: {
      fontSize: font.headline,
      fontWeight: '600',
      color: '#FFFFFF',
    },
    pressed: {
      opacity: 0.6,
    },
  });
