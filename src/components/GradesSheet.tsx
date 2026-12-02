import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Group, Row } from './Group';
import { Sheet } from './Sheet';
import type { CampusGrade } from '../services/campusClient';
import { useCampus } from '../state/CampusContext';
import { font, radius, spacing, type Palette } from '../theme';
import { useTheme, useThemedStyles } from '../state/ThemeContext';

/** 分数对应的强调色：优秀 / 良好 / 及格 / 不及格 */
function scoreColor(colors: Palette, score: number) {
  if (!score) return colors.tertiaryLabel;
  if (score >= 85) return colors.green;
  if (score >= 75) return colors.blue;
  if (score >= 60) return colors.orange;
  return colors.red;
}

/** 「2025-2026 第2学期」→ 排序键，越大越新；2025-2026 第2学期 = 20262 */
function termKey(term: string) {
  const year = /(\d{4})-(\d{4})/.exec(term)?.[2] ?? '0';
  const no = /第\s*([12])\s*学期/.exec(term)?.[1] ?? '0';
  return Number(year) * 10 + Number(no);
}

/** 按学分加权的绩点 */
function weightedGpa(list: CampusGrade[]) {
  const credits = list.reduce((sum, item) => sum + item.credit, 0);
  if (!credits) return 0;
  return list.reduce((sum, item) => sum + item.credit * item.gpa, 0) / credits;
}

/**
 * 成绩单弹层。
 *
 * 只展示「最近一个有成绩的学期」：
 * 现在是 2026-2027 第 1 学期，成绩还没出，就只显示上学期的 **2025-2026 第 2 学期**，
 * 而不是把 2025-2026 的两个学期都铺出来。
 * （`person!historyCourseGrade.action` 一次请求就返回全部学期，不需要抓两次。）
 *
 * 顶部 GPA 是门户「计划完成情况」的累计口径，右侧是该学期的学期 GPA。
 */
export function GradesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const campus = useCampus();
  const grades = useMemo(() => campus.data?.grades ?? [], [campus.data?.grades]);

  /** 最近一个有成绩的学期 */
  const latest = useMemo(() => {
    const map = new Map<string, CampusGrade[]>();
    for (const grade of grades) {
      const term = grade.term || '未标注学期';
      const list = map.get(term) ?? [];
      list.push(grade);
      map.set(term, list);
    }
    const terms = [...map.keys()].sort((a, b) => termKey(b) - termKey(a));
    const term = terms[0];
    if (!term) return null;
    const list = map.get(term) ?? [];
    return {
      term,
      list,
      credits: list.reduce((sum, item) => sum + item.credit, 0),
      gpa: weightedGpa(list),
    };
  }, [grades]);

  const required = campus.requiredCredits;

  return (
    <Sheet visible={visible} title="成绩单" onClose={onClose} maxHeight="90%">
      <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
        {latest ? (
          <>
            {/* GPA 概览：累计 GPA · 该学期 GPA · 学分 · 课程数 */}
            <View style={styles.hero}>
              <View style={styles.heroRow}>
                <View style={styles.heroCell}>
                  <Text style={styles.heroValue}>{campus.gpa ? campus.gpa.toFixed(2) : '—'}</Text>
                  <Text style={styles.heroLabel}>GPA</Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.heroCell}>
                  <Text style={styles.heroValue}>{latest.gpa ? latest.gpa.toFixed(2) : '—'}</Text>
                  <Text style={styles.heroLabel}>该学期GPA</Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.heroCell}>
                  <Text style={styles.heroValue}>
                    {campus.credits ? campus.credits.toFixed(1) : '—'}
                    {required ? <Text style={styles.heroUnit}> / {required}</Text> : null}
                  </Text>
                  <Text style={styles.heroLabel}>实修 / 要求</Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.heroCell}>
                  <Text style={styles.heroValue}>{latest.list.length}</Text>
                  <Text style={styles.heroLabel}>课程数</Text>
                </View>
              </View>
              <Text style={styles.heroFoot}>
                GPA 与学分取自门户「计划完成情况」 · 下列成绩为 {latest.term}
              </Text>
            </View>

            <Group
              title={latest.term}
              footer={`${latest.list.length} 门 · ${latest.credits.toFixed(1)} 学分 · 学期 GPA ${latest.gpa.toFixed(
                2
              )}`}
            >
              {latest.list.map((grade) => (
                <Row
                  key={grade.id}
                  title={grade.name}
                  subtitle={[`${grade.credit} 学分`, grade.type].filter(Boolean).join(' · ')}
                  right={
                    <View style={styles.scoreWrap}>
                      <Text style={[styles.score, { color: scoreColor(colors, grade.score) }]}>
                        {grade.score || '—'}
                      </Text>
                      {grade.gpa ? (
                        <Text style={styles.scoreGpa}>绩点 {grade.gpa.toFixed(1)}</Text>
                      ) : null}
                    </View>
                  }
                />
              ))}
            </Group>

            <Text style={styles.footnote}>
              本学期成绩发布前，这里显示最近一个有成绩的学期；数据仅读取，不会修改教务系统里的任何信息。
            </Text>
          </>
        ) : (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Ionicons name="stats-chart-outline" size={26} color={colors.tertiaryLabel} />
            </View>
            <Text style={styles.emptyTitle}>还没有成绩数据</Text>
            <Text style={styles.emptyText}>
              {campus.isLoggedIn
                ? '本学期成绩可能尚未发布，可以在「同步数据」里重新同步一次。'
                : '登录教务系统并同步后，这里会显示每门课的成绩与 GPA。'}
            </Text>
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    hero: {
      backgroundColor: colors.card,
      borderRadius: radius.card,
      paddingVertical: spacing.l,
      paddingHorizontal: spacing.s,
      marginBottom: spacing.xxl,
    },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    heroCell: {
      flex: 1,
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 2,
    },
    heroDivider: {
      width: StyleSheet.hairlineWidth,
      alignSelf: 'stretch',
      backgroundColor: colors.separator,
      marginVertical: 2,
    },
    heroValue: {
      fontSize: font.headline + 2,
      fontWeight: '700',
      color: colors.label,
      letterSpacing: -0.4,
    },
    heroUnit: {
      fontSize: font.caption,
      fontWeight: '500',
      color: colors.secondaryLabel,
    },
    heroLabel: {
      fontSize: 11,
      color: colors.secondaryLabel,
    },
    heroFoot: {
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      textAlign: 'center',
      marginTop: spacing.m,
      paddingHorizontal: spacing.s,
    },
    scoreWrap: {
      alignItems: 'flex-end',
      gap: 1,
    },
    score: {
      fontSize: font.headline,
      fontWeight: '700',
      letterSpacing: -0.3,
    },
    scoreGpa: {
      fontSize: font.caption,
      color: colors.tertiaryLabel,
    },
    footnote: {
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      lineHeight: 16,
      marginTop: spacing.s,
      marginHorizontal: spacing.l,
    },
    empty: {
      alignItems: 'center',
      paddingVertical: spacing.xxxl,
      paddingHorizontal: spacing.xl,
      gap: spacing.s,
    },
    emptyIcon: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: colors.fill,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.x,
    },
    emptyTitle: {
      fontSize: font.headline,
      fontWeight: '600',
      color: colors.label,
    },
    emptyText: {
      fontSize: font.footnote,
      color: colors.secondaryLabel,
      textAlign: 'center',
      lineHeight: 19,
    },
  });
