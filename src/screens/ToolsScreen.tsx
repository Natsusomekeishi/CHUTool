import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { AlertDialog } from '../components/AlertDialog';
import { ClassroomSheet } from '../components/ClassroomSheet';
import { ExamsSheet } from '../components/ExamsSheet';
import { NoticeSheet } from '../components/NoticeSheet';
import { GradesSheet } from '../components/GradesSheet';
import { Screen } from '../components/Screen';
import { QUICK_TOOLS, TOOL_SECTIONS, type Tool } from '../data/appData';
import { useCampus } from '../state/CampusContext';
import { font, radius, spacing, type Palette } from '../theme';
import { useTheme, useThemedStyles } from '../state/ThemeContext';

/** 有专属页面（弹层）的工具 */
const GRADES_TOOLS = new Set(['score', 'gpa']);

/** 已确认能从教务系统（EAMS）取到数据的工具 */
const CAMPUS_BACKED = new Set([
  'score',
  'gpa',
  'exam',
  'schedule',
  'calendar',
  'empty-room',
  'notice',
]);

/** QQ 频道板块的 key 前缀 */
const QQ_PREFIX = 'qq-';

type DialogState = {
  title: string;
  message: string;
  /** 需要登录才能用时多一个「去登录」按钮 */
  needLogin?: boolean;
};

function buzz() {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  }
}

export function ToolsScreen() {

  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const campus = useCampus();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [gradesOpen, setGradesOpen] = useState(false);
  const [examsOpen, setExamsOpen] = useState(false);
  const [classroomOpen, setClassroomOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);

  const closeDialog = () => setDialog(null);

  const handlePress = (tool: Tool) => {
    buzz();

    if (tool.key.startsWith(QQ_PREFIX)) {
      setDialog({
        title: tool.label,
        message: `「${tool.label}」是长安大学 QQ 频道里的板块。频道入口正在接入，接入后可直接跳转。`,
      });
      return;
    }

    if (!CAMPUS_BACKED.has(tool.key)) {
      setDialog({
        title: tool.label,
        message: `「${tool.label}」需要对接学校其它平台的数据，暂时还没有可用的接口。`,
      });
      return;
    }

    if (!campus.isLoggedIn) {
      setDialog({
        title: tool.label,
        message:
          tool.key === 'notice'
            ? '学校通知来自信息门户，需要先在 App 里登录一次统一身份认证（建议勾选「7 天免登录」）。'
            : `${tool.label}需要登录教务系统并同步一次后才能使用。`,
        needLogin: true,
      });
      return;
    }

    if (GRADES_TOOLS.has(tool.key)) {
      setGradesOpen(true);
      return;
    }

    if (tool.key === 'exam') {
      setExamsOpen(true);
      return;
    }

    if (tool.key === 'empty-room') {
      setClassroomOpen(true);
      return;
    }

    if (tool.key === 'notice') {
      setNoticeOpen(true);
      return;
    }

    setDialog({
      title: tool.label,
      message: `${campus.data?.term ?? ''}\n当前第 ${campus.data?.week ?? '-'} 周 · 共 20 周\n开学时间与放假安排以学校通知为准。`,
    });
  };

  return (
    <Screen title="小工具" subtitle="长安大学校园服务集合">
      {/* 常用四个 */}
      <View style={styles.quickCard}>
        {QUICK_TOOLS.map((tool, index) => (
          <Pressable
            key={tool.key}
            accessibilityRole="button"
            accessibilityLabel={tool.label}
            onPress={() => handlePress(tool)}
            style={({ pressed }) => [styles.quickItem, pressed && styles.pressed]}
          >
            <View style={[styles.quickIcon, { backgroundColor: tool.background }]}>
              <Ionicons name={tool.icon} size={22} color={tool.color} />
              {tool.badge ? (
                <View style={styles.tileBadge}>
                  <Text style={styles.tileBadgeText}>{tool.badge}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.quickLabel}>{tool.label}</Text>
            {index < QUICK_TOOLS.length - 1 ? <View style={styles.quickDivider} /> : null}
          </Pressable>
        ))}
      </View>

      {TOOL_SECTIONS.map((section) => (
        <View key={section.title} style={styles.section}>
          <Text style={styles.sectionTitle}>{section.title}</Text>
          <View style={styles.gridCard}>
            {section.items.map((tool) => (
              <Pressable
                key={tool.key}
                accessibilityRole="button"
                accessibilityLabel={tool.label}
                onPress={() => handlePress(tool)}
                style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
              >
                <View style={[styles.tileIcon, { backgroundColor: tool.background }]}>
                  <Ionicons name={tool.icon} size={22} color={tool.color} />
                  {tool.badge ? (
                    <View style={styles.tileBadge}>
                      <Text style={styles.tileBadgeText}>{tool.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.tileLabel} numberOfLines={1}>
                  {tool.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}

      <View style={styles.notice}>
        <Ionicons name="information-circle-outline" size={15} color={colors.secondaryLabel} />
        <Text style={styles.noticeText}>
          已接入教务系统（课表、成绩、考试、空教室、校历）与信息门户（学校通知）；校园卡、食堂、二手市场等数据不在其中，仍需对接学校其他平台。
        </Text>
      </View>

      <AlertDialog
        visible={Boolean(dialog)}
        title={dialog?.title ?? ''}
        message={dialog?.message}
        actions={
          dialog?.needLogin
            ? [
                { label: '取消', tone: 'cancel', onPress: closeDialog },
                {
                  label: '去登录',
                  onPress: () => {
                    closeDialog();
                    campus.openSheet();
                  },
                },
              ]
            : [{ label: '知道了', onPress: closeDialog }]
        }
        onDismiss={closeDialog}
      />

      <GradesSheet visible={gradesOpen} onClose={() => setGradesOpen(false)} />
      <ExamsSheet visible={examsOpen} onClose={() => setExamsOpen(false)} />
      <ClassroomSheet visible={classroomOpen} onClose={() => setClassroomOpen(false)} />
      <NoticeSheet visible={noticeOpen} onClose={() => setNoticeOpen(false)} />
    </Screen>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    quickCard: {
      flexDirection: 'row',
      backgroundColor: colors.card,
      borderRadius: radius.card,
      paddingVertical: spacing.m,
      marginBottom: spacing.xxl,
    },
    quickItem: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s,
    },
    quickIcon: {
      width: 46,
      height: 46,
      borderRadius: radius.tile,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickLabel: {
      marginTop: 6,
      fontSize: font.caption,
      color: colors.label,
    },
    quickDivider: {
      position: 'absolute',
      right: 0,
      top: 6,
      bottom: 6,
      width: StyleSheet.hairlineWidth,
      backgroundColor: colors.separator,
    },
    section: {
      marginBottom: spacing.xxl,
    },
    sectionTitle: {
      fontSize: font.footnote,
      color: colors.secondaryLabel,
      marginLeft: spacing.l,
      marginBottom: spacing.s,
    },
    gridCard: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      backgroundColor: colors.card,
      borderRadius: radius.card,
      paddingVertical: spacing.s,
    },
    tile: {
      width: '33.3333%',
      alignItems: 'center',
      paddingVertical: spacing.m,
    },
    tileIcon: {
      width: 46,
      height: 46,
      borderRadius: radius.tile,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tileLabel: {
      marginTop: 6,
      fontSize: font.caption,
      color: colors.label,
      maxWidth: 92,
    },
    tileBadge: {
      position: 'absolute',
      top: -4,
      right: -6,
      backgroundColor: colors.red,
      borderRadius: radius.pill,
      paddingHorizontal: 5,
      paddingVertical: 0.5,
    },
    tileBadgeText: {
      fontSize: 9,
      color: '#FFFFFF',
      fontWeight: '700',
    },
    pressed: {
      opacity: 0.55,
    },
    notice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      paddingHorizontal: spacing.l,
    },
    noticeText: {
      flex: 1,
      fontSize: font.caption,
      lineHeight: 17,
      color: colors.secondaryLabel,
    },
  });
