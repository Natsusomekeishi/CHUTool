import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ExamsSheet } from '../components/ExamsSheet';
import { AlertDialog } from '../components/AlertDialog';
import { GradesSheet } from '../components/GradesSheet';
import { Group, Row, SwitchRow } from '../components/Group';
import { NotificationsSheet } from '../components/NotificationsSheet';
import { OptionDialog } from '../components/OptionDialog';
import { ReminderSheet } from '../components/ReminderSheet';
import { Screen } from '../components/Screen';
import { AREA_HINT, AREA_LABEL, PERIOD_TIMES, type PeriodArea } from '../services/periodTimes';
import { formatLastSync, formatSyncTime } from '../services/syncScheduler';
import { useCampus } from '../state/CampusContext';
import { useSettings } from '../state/SettingsContext';
import {
  THEME_OPTIONS,
  useTheme,
  useThemedStyles,
  type ThemePreference,
} from '../state/ThemeContext';
import { useNoticeInbox } from '../state/useReminderNotices';
import { font, radius, spacing, type Palette } from '../theme';

const EMPTY = '—';

/** 「深色外观」行右侧显示的文字 */
const THEME_LABEL: Record<ThemePreference, string> = {
  system: '跟随系统',
  light: '浅色',
  dark: '深色',
};

/** 版本号直接读 app.json，避免界面与配置不一致 */
const APP_VERSION = Constants.expoConfig?.version ?? '0.0.1';

function feedback() {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => undefined);
  }
}

export function ProfileScreen({ onOpenTimetable }: { onOpenTimetable?: () => void }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const campus = useCampus();
  const { periodArea, setPeriodArea, reminders, updateReminders, refreshNotices } = useSettings();
  const { preference: themePreference, setPreference: setThemePreference } = useTheme();
  const { unreadCount } = useNoticeInbox();
  const [areaOpen, setAreaOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [gradesOpen, setGradesOpen] = useState(false);
  const [examsOpen, setExamsOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [digestTimeOpen, setDigestTimeOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);

  const periodCount = PERIOD_TIMES[periodArea].length;

  const student = campus.data?.student;
  const isLoggedIn = campus.isLoggedIn;
  const name = student?.name || '未登录';
  const initial = student?.name ? student.name.slice(0, 1) : '·';
  const majorLine = student
    ? [student.major, student.grade].filter(Boolean).join(' · ')
    : '登录教务系统后显示学籍信息';
  const idLine = student?.studentId ? `学号 ${student.studentId}` : '尚未绑定教务账号';

  /** 只算「已排定」的场次，未排考的不计入 */
  const examCount = (campus.data?.exams ?? []).filter((exam) => !exam.pending).length;

  const stats = [
    { label: '本学期课程', value: campus.data ? String(campus.data.courses.length) : EMPTY, unit: '门' },
    { label: '已修学分', value: campus.data ? campus.credits.toFixed(1) : EMPTY, unit: '分' },
    { label: 'GPA', value: campus.data ? campus.gpa.toFixed(2) : EMPTY, unit: '' },
  ];

  return (
    <Screen
      title="我的"
      subtitle={
        campus.data
          ? `教务已连接 · ${campus.data.term}`
          : isLoggedIn
          ? '数据已同步'
          : '登录教务系统后可同步课表与成绩'
      }
    >
      {/* 个人信息卡 */}
      <View style={styles.profileCard}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isLoggedIn ? '查看个人资料' : '登录教务系统'}
          onPress={() => {
            feedback();
            if (!isLoggedIn) {
              campus.openSheet();
              return;
            }
            Alert.alert(
              '个人资料',
              [student?.college, student?.major, student?.className, idLine]
                .filter(Boolean)
                .join('\n')
            );
          }}
          style={({ pressed }) => [styles.profileTop, pressed && styles.pressed]}
        >
          <View style={[styles.avatar, !student && styles.avatarEmpty]}>
            {student ? (
              <Text style={styles.avatarText}>{initial}</Text>
            ) : (
              <Ionicons name="person" size={24} color={colors.gray} />
            )}
          </View>
          <View style={styles.profileText}>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.major}>{majorLine}</Text>
            <Text style={styles.studentId}>{idLine}</Text>
          </View>
          <Ionicons
            name={isLoggedIn ? 'chevron-forward' : 'add-circle'}
            size={isLoggedIn ? 16 : 22}
            color={isLoggedIn ? colors.tertiaryLabel : colors.blue}
          />
        </Pressable>

        <View style={styles.statRow}>
          {stats.map((stat, index) => (
            <View key={stat.label} style={styles.statCell}>
              <View style={styles.statValueRow}>
                <Text style={styles.statValue}>{stat.value}</Text>
                {stat.unit && stat.value !== EMPTY ? (
                  <Text style={styles.statUnit}>{stat.unit}</Text>
                ) : null}
              </View>
              <Text style={styles.statLabel}>{stat.label}</Text>
              {index < stats.length - 1 ? <View style={styles.statDivider} /> : null}
            </View>
          ))}
        </View>
      </View>

      <Group
        title="我的"
        footer={
          isLoggedIn
            ? `上次同步：${formatSyncTime(campus.lastSyncAt)} · 上午、下午首次打开 App 会自动更新。`
            : '登录后将同步课表、成绩、考试与学籍信息，仅保存在本机。'
        }
      >
        <Row
          icon="cloud-download-outline"
          title="同步数据"
          subtitle={
            campus.status === 'needs-verification'
              ? '自动同步失败，请重新登录'
              : isLoggedIn
                ? `上次同步 ${formatLastSync(campus.lastSyncAt)}`
                : '登录信息门户后同步'
          }
          value={campus.status === 'needs-verification' ? '需登录' : isLoggedIn ? '已同步' : '未登录'}
          iconColor={
            campus.status === 'needs-verification' ? colors.orange : colors.green
          }
          iconBackground={
            campus.status === 'needs-verification'
              ? 'rgba(255,149,0,0.12)'
              : 'rgba(52,199,89,0.12)'
          }
          chevron
          onPress={() => {
            feedback();
            campus.openSheet();
          }}
        />
        <Row
          icon="calendar-outline"
          title="我的课表"
          value={campus.data ? `${campus.data.courses.length} 门` : EMPTY}
          iconColor={colors.blue}
          iconBackground={colors.blueSoft}
          chevron
          onPress={() => {
            feedback();
            onOpenTimetable?.();
          }}
        />
        <Row
          icon="stats-chart-outline"
          title="成绩单"
          value={campus.data ? campus.gpa.toFixed(2) : EMPTY}
          iconColor={colors.indigo}
          iconBackground="rgba(88,86,214,0.12)"
          chevron
          onPress={() => {
            feedback();
            setGradesOpen(true);
          }}
        />
        <Row
          icon="document-text-outline"
          title="考试安排"
          value={campus.data ? `${examCount} 场` : EMPTY}
          iconColor={colors.orange}
          iconBackground="rgba(255,149,0,0.12)"
          chevron
          onPress={() => {
            feedback();
            setExamsOpen(true);
          }}
        />
        <Row
          icon="notifications-outline"
          title="消息通知"
          badge={unreadCount ? String(unreadCount) : undefined}
          iconColor={colors.pink}
          iconBackground="rgba(255,45,85,0.12)"
          chevron
          onPress={() => {
            feedback();
            // 先同步一次真实的通知日志，再打开列表
            void refreshNotices();
            setNotificationsOpen(true);
          }}
        />
      </Group>

      <Group title="通用设置">
        <SwitchRow
          icon="alarm-outline"
          title="上课提醒"
          value={reminders.classEnabled}
          onValueChange={(next) => {
            feedback();
            void updateReminders({ classEnabled: next });
          }}
          iconColor={colors.green}
          iconBackground="rgba(52,199,89,0.12)"
        />
        <SwitchRow
          icon="document-text-outline"
          title="考试提醒"
          value={reminders.examEnabled}
          onValueChange={(next) => {
            feedback();
            void updateReminders({ examEnabled: next });
          }}
          iconColor={colors.orange}
          iconBackground="rgba(255,149,0,0.12)"
        />
        <Row
          icon="options-outline"
          title="提醒设置"
          value="点击设置"
          iconColor={colors.pink}
          iconBackground="rgba(255,45,85,0.12)"
          chevron
          onPress={() => {
            feedback();
            setReminderOpen(true);
          }}
        />
        <Row
          icon="time-outline"
          title="作息时间"
          value={`${AREA_LABEL[periodArea]} · ${periodCount} 节`}
          iconColor={colors.indigo}
          iconBackground="rgba(88,86,214,0.12)"
          chevron
          onPress={() => {
            feedback();
            setAreaOpen(true);
          }}
        />
        <Row
          icon="moon-outline"
          title="深色外观"
          value={THEME_LABEL[themePreference]}
          iconColor={colors.purple}
          iconBackground="rgba(175,82,222,0.12)"
          chevron
          onPress={() => {
            feedback();
            setThemeOpen(true);
          }}
        />
        <Row
          icon="trash-outline"
          title="清理缓存"
          subtitle="清除缓存数据，下次需重新登录"
          value={campus.data ? '1 份同步数据' : '无缓存'}
          iconColor={colors.gray}
          iconBackground={colors.fill}
          chevron
          onPress={() => {
            feedback();
            setClearOpen(true);
          }}
        />
      </Group>

      <Group title="关于" footer="霓裳助手为长安大学学生自建工具集，与学校官方无关。">
        <Row
          icon="information-circle-outline"
          title="版本"
          value={`${APP_VERSION} (1)`}
          iconColor={colors.blue}
          iconBackground={colors.blueSoft}
        />
        <Row
          icon="chatbubble-ellipses-outline"
          title="意见反馈"
          iconColor={colors.teal}
          iconBackground="rgba(48,176,199,0.12)"
          chevron
          onPress={() => {
            feedback();
            Alert.alert('意见反馈', '欢迎在 GitHub 仓库提 Issue。');
          }}
        />
        <Row
          icon="shield-checkmark-outline"
          title="隐私与安全"
          iconColor={colors.green}
          iconBackground="rgba(52,199,89,0.12)"
          chevron
          onPress={() =>
            Alert.alert(
              '隐私与安全',
              '登录信息（Cookie 与会话）只留在本机的 WebView 里，同步数据缓存在本机，不会上传服务器；同步只读取，不会修改教务系统里的任何信息。'
            )
          }
        />
      </Group>

      <Text style={styles.footer}>霓裳助手 · CHUTool {APP_VERSION}</Text>
      <Text style={styles.footerSub}>为长安大学同学打造</Text>

      <AlertDialog
        visible={clearOpen}
        title="清理缓存"
        message="会清除本机保存的课表、成绩、考试安排与登录状态，下次打开需要重新登录信息门户。确认清除？"
        actions={[
          { label: '取消', tone: 'cancel', onPress: () => setClearOpen(false) },
          {
            label: '清除',
            tone: 'destructive',
            onPress: () => {
              setClearOpen(false);
              void campus.logout();
            },
          },
        ]}
        onDismiss={() => setClearOpen(false)}
      />

      <OptionDialog<ThemePreference>
        visible={themeOpen}
        title="深色外观"
        message="跟随系统时会随手机的深色模式自动切换"
        value={themePreference}
        options={THEME_OPTIONS.map((option) => ({ ...option }))}
        onSelect={(next) => {
          feedback();
          setThemeOpen(false);
          void setThemePreference(next);
        }}
        onCancel={() => setThemeOpen(false)}
      />

      <OptionDialog<PeriodArea>
        visible={areaOpen}
        title="作息时间"
        message="课表里的上课时间会按所选校区的作息表重新换算"
        value={periodArea}
        options={([
          { value: 'north', label: `${AREA_LABEL.north}（渭水）`, hint: AREA_HINT.north },
          { value: 'south', label: `${AREA_LABEL.south}（本部）`, hint: AREA_HINT.south },
        ] as const).map((item) => ({ ...item }))}
        onSelect={(next) => {
          feedback();
          setAreaOpen(false);
          void setPeriodArea(next);
        }}
        onCancel={() => setAreaOpen(false)}
      />

      <GradesSheet visible={gradesOpen} onClose={() => setGradesOpen(false)} />
      <ExamsSheet visible={examsOpen} onClose={() => setExamsOpen(false)} />
      <NotificationsSheet
        visible={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />
      <ReminderSheet
        visible={reminderOpen}
        onClose={() => setReminderOpen(false)}
        timePickerOpen={digestTimeOpen}
        onOpenTimePicker={() => setDigestTimeOpen(true)}
        onCloseTimePicker={() => setDigestTimeOpen(false)}
      />
    </Screen>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    profileCard: {
      backgroundColor: colors.card,
      borderRadius: radius.card,
      marginBottom: spacing.xxl,
      overflow: 'hidden',
    },
    profileTop: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: spacing.l,
      gap: spacing.m,
    },
    pressed: {
      opacity: 0.6,
    },
    avatar: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.blue,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarEmpty: {
      backgroundColor: colors.fill,
    },
    avatarText: {
      color: '#FFFFFF',
      fontSize: 22,
      fontWeight: '600',
    },
    profileText: {
      flex: 1,
    },
    name: {
      fontSize: font.title2 - 2,
      fontWeight: '600',
      color: colors.label,
      letterSpacing: -0.3,
    },
    major: {
      fontSize: font.footnote,
      color: colors.secondaryLabel,
      marginTop: 3,
    },
    studentId: {
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      marginTop: 2,
    },
    statRow: {
      flexDirection: 'row',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
      paddingVertical: spacing.m,
    },
    statCell: {
      flex: 1,
      alignItems: 'center',
    },
    statValueRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 2,
    },
    statValue: {
      fontSize: font.title2 - 2,
      fontWeight: '600',
      color: colors.label,
    },
    statUnit: {
      fontSize: font.caption,
      color: colors.secondaryLabel,
    },
    statLabel: {
      fontSize: font.caption,
      color: colors.secondaryLabel,
      marginTop: 2,
    },
    statDivider: {
      position: 'absolute',
      right: 0,
      top: 4,
      bottom: 4,
      width: StyleSheet.hairlineWidth,
      backgroundColor: colors.separator,
    },
    footer: {
      textAlign: 'center',
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      marginTop: -spacing.s,
    },
    footerSub: {
      textAlign: 'center',
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      marginTop: 2,
    },
  });
