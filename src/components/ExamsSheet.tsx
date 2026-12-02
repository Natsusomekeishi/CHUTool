import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Group, Row } from './Group';
import { Sheet } from './Sheet';
import { useCampus } from '../state/CampusContext';
import { font, radius, spacing, type Palette } from '../theme';
import { useTheme, useThemedStyles } from '../state/ThemeContext';

/** 把 `2026-11-05` 变成「11月5日 周四」 */
function formatDate(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  const [, year, month, day] = match;
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][
    new Date(Number(year), Number(month) - 1, Number(day)).getDay()
  ];
  return `${Number(month)}月${Number(day)}日 ${weekday}`;
}

/**
 * 考试安排弹层。
 * 「我的 - 考试安排」和小工具里的「考试安排」共用这一个。
 * 只展示当前学期；教务里标「时间未安排」的科目也会列出，但归到「待安排」。
 */
export function ExamsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const campus = useCampus();
  const exams = campus.data?.exams ?? [];
  const scheduled = exams.filter((exam) => !exam.pending);
  const pending = exams.filter((exam) => exam.pending);

  return (
    <Sheet visible={visible} title="考试安排" onClose={onClose} maxHeight="88%">
      <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
        {exams.length ? (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroValue}>{scheduled.length}</Text>
              <View style={styles.heroText}>
                <Text style={styles.heroTitle}>
                  {scheduled.length ? '场考试已排定' : '还没有排定的考试'}
                </Text>
                <Text style={styles.heroSub}>
                  {campus.data?.term ?? ''}
                  {pending.length ? ` · 另有 ${pending.length} 门待安排` : ''}
                </Text>
              </View>
            </View>

            {scheduled.length ? (
              <Group title="已排定">
                {scheduled.map((exam) => (
                  <Row
                    key={exam.id}
                    title={exam.name}
                    subtitle={[formatDate(exam.date), exam.time].filter(Boolean).join(' · ')}
                    value={exam.location || '地点待定'}
                    right={
                      exam.seat ? (
                        <View style={styles.seat}>
                          <Text style={styles.seatText}>{exam.seat} 号</Text>
                        </View>
                      ) : undefined
                    }
                  />
                ))}
              </Group>
            ) : null}

            {pending.length ? (
              <Group
                title="待安排"
                footer="教务系统还没公布这些科目的考试时间与考场，公布后重新同步即可更新。"
              >
                {pending.map((exam) => (
                  <Row
                    key={exam.id}
                    title={exam.name}
                    subtitle={exam.type || '时间地点待定'}
                    right={
                      <View style={styles.pendingChip}>
                        <Text style={styles.pendingText}>未排考</Text>
                      </View>
                    }
                  />
                ))}
              </Group>
            ) : null}

            <Text style={styles.footnote}>
              数据来自教务系统「我的考试」，时间地点以学校公布为准，请提前 15 分钟到达考场。
            </Text>
          </>
        ) : (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Ionicons name="document-text-outline" size={26} color={colors.tertiaryLabel} />
            </View>
            <Text style={styles.emptyTitle}>暂无考试安排</Text>
            <Text style={styles.emptyText}>
              {campus.isLoggedIn
                ? '本学期还没有排考，等教务系统公布后重新同步即可。'
                : '登录教务系统并同步后，这里会显示考试时间与考场。'}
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
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.m,
      backgroundColor: colors.card,
      borderRadius: radius.card,
      paddingVertical: spacing.l,
      paddingHorizontal: spacing.l,
      marginBottom: spacing.xxl,
    },
    heroValue: {
      fontSize: font.largeTitle - 6,
      fontWeight: '700',
      color: colors.orange,
      letterSpacing: -1,
    },
    heroText: {
      flex: 1,
      gap: 2,
    },
    heroTitle: {
      fontSize: font.subhead,
      fontWeight: '600',
      color: colors.label,
    },
    heroSub: {
      fontSize: font.caption,
      color: colors.secondaryLabel,
    },
    seat: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.pill,
      backgroundColor: colors.fill,
    },
    seatText: {
      fontSize: font.caption,
      fontWeight: '600',
      color: colors.secondaryLabel,
    },
    pendingChip: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,149,0,0.12)',
    },
    pendingText: {
      fontSize: font.caption,
      fontWeight: '600',
      color: colors.orange,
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
