import { Ionicons } from '@expo/vector-icons';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Group, Row } from './Group';
import { Sheet } from './Sheet';
import { noticeTimeText, type ReminderNotice } from '../services/reminders';
import { useSettings } from '../state/SettingsContext';
import { useNoticeInbox, useReminderNotices } from '../state/useReminderNotices';
import { font, radius, spacing, type Palette } from '../theme';
import { useTheme, useThemedStyles } from '../state/ThemeContext';

const kindMeta = (colors: Palette, kind: ReminderNotice['kind']) => {
  if (kind === 'exam') return { icon: 'document-text-outline' as const, color: colors.orange };
  if (kind === 'digest') return { icon: 'moon-outline' as const, color: colors.indigo };
  return { icon: 'alarm-outline' as const, color: colors.green };
};

function NoticeRow({ notice, unread }: { notice: ReminderNotice; unread?: boolean }) {

  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const meta = kindMeta(colors, notice.kind);
  return (
    <Row
      icon={meta.icon}
      iconColor={meta.color}
      title={notice.title}
      subtitle={notice.body}
      value={noticeTimeText(notice.at)}
      right={
        unread ? (
          <View style={styles.dot} accessibilityLabel="未读" />
        ) : undefined
      }
    />
  );
}

/**
 * 消息通知。
 *
 * 这里只放**已经到点发出**的提醒：打开时顶部是未读，关掉时把未读时间线更新为当前时刻，
 * 所以「点进去就已读了」，角标也随之清零。读过的都收在下面的「通知历史」里。
 */
export function NotificationsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {

  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const { reminders, markNoticesRead } = useSettings();
  const { history, unread, read } = useNoticeInbox();
  const upcoming = useReminderNotices();

  const nothingOn =
    !reminders.classEnabled && !reminders.examEnabled && !reminders.digestEnabled;
  const next = upcoming[0];

  return (
    <Sheet
      visible={visible}
      title="消息通知"
      onClose={() => {
        // 关掉就算读过了：下次进来这些都会落到「通知历史」
        void markNoticesRead();
        onClose();
      }}
      maxHeight="88%"
    >
      <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
        {history.length ? (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroValue}>{unread.length}</Text>
              <View style={styles.heroText}>
                <Text style={styles.heroTitle}>
                  {unread.length ? '条未读通知' : '没有未读通知'}
                </Text>
                <Text style={styles.heroSub}>
                  {unread.length
                    ? `共收到 ${history.length} 条 · 关闭本页后全部标记为已读`
                    : `共收到 ${history.length} 条 · 全部已读`}
                </Text>
              </View>
            </View>

            {unread.length ? (
              <Group title="未读">
                {unread.map((notice) => (
                  <NoticeRow key={notice.id} notice={notice} unread />
                ))}
              </Group>
            ) : null}

            <Group
              title="通知历史"
              footer={
                read.length
                  ? '已读的通知保留 1 周；未读的会一直留着（超过 2 周才会清）。'
                  : '只有真的发出过的提醒才会归档到这里。'
              }
            >
              {read.length ? (
                read.map((notice) => <NoticeRow key={notice.id} notice={notice} />)
              ) : (
                <Row
                  icon="time-outline"
                  title="暂无已读通知"
                  subtitle="读过之后会归档到这里"
                  iconColor={colors.gray}
                  iconBackground={colors.fill}
                />
              )}
            </Group>

            {next ? (
              <View style={styles.notice}>
                <Ionicons name="alarm-outline" size={15} color={colors.secondaryLabel} />
                <Text style={styles.noticeText}>
                  下一条提醒：{noticeTimeText(next.at)} · {next.title}
                  {Platform.OS === 'web' ? '（网页预览不会真的弹出系统通知）' : ''}
                </Text>
              </View>
            ) : null}
          </>
        ) : (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Ionicons name="notifications-off-outline" size={26} color={colors.tertiaryLabel} />
            </View>
            <Text style={styles.emptyTitle}>
              {nothingOn ? '还没有开启任何提醒' : '还没有收到过通知'}
            </Text>
            <Text style={styles.emptyText}>
              {nothingOn
                ? '在「我的 - 提醒设置」里打开上课提醒或考试提醒，之后这里就会出现对应的通知。'
                : Platform.OS === 'web'
                  ? '网页预览不会真的发出系统通知，装到手机上并允许通知后，收到的提醒才会记在这里。'
                  : next
                    ? `下一条提醒在 ${noticeTimeText(next.at)}，到点发出后会出现在这里。`
                    : '同步一次课表与考试数据后，上课和考试提醒就会开始推送。'}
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
      color: colors.blue,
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
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.blue,
    },
    notice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      paddingHorizontal: spacing.l,
      marginTop: -spacing.s,
    },
    noticeText: {
      flex: 1,
      fontSize: font.caption,
      lineHeight: 17,
      color: colors.secondaryLabel,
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
