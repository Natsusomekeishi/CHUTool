import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Group, Row, SwitchRow } from './Group';
import { OptionDialog } from './OptionDialog';
import { Sheet } from './Sheet';
import {
  CLASS_LEAD_OPTIONS,
  DIGEST_TIME_OPTIONS,
  EXAM_LEAD_OPTIONS,
  type ReminderPrefs,
} from '../services/reminders';
import { useSettings } from '../state/SettingsContext';
import { font, spacing, type Palette } from '../theme';
import { useTheme, useThemedStyles } from '../state/ThemeContext';

/**
 * 可多选的圆形数字选项。
 * 选中时只有圈和圈里的数字变蓝（外加一层很淡的蓝底），未选中是灰色。
 */
function CircleChip({
  label,
  selected,
  disabled,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const styles = useThemedStyles(createStyles);

  const active = selected && !disabled;
  return (
    <View style={styles.chipCell}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ selected, disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.chip,
          active && styles.chipSelected,
          disabled && styles.chipDisabled,
          pressed && styles.chipPressed,
        ]}
      >
        <Text style={[styles.chipText, active && styles.chipTextSelected]}>{label}</Text>
      </Pressable>
    </View>
  );
}

/** 提醒设置：课前 / 考前 / 前一天晚上 */
export function ReminderSheet({
  visible,
  onClose,
  timePickerOpen,
  onOpenTimePicker,
  onCloseTimePicker,
}: {
  visible: boolean;
  onClose: () => void;
  timePickerOpen: boolean;
  onOpenTimePicker: () => void;
  onCloseTimePicker: () => void;
}) {

  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const { reminders, updateReminders } = useSettings();

  const toggle = (key: 'classLeadMinutes' | 'examLeadDays', value: number) => {
    const list: number[] = reminders[key];
    const next = list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
    // 至少留一个，否则这一项提醒等于没开
    if (!next.length) return;
    void updateReminders({ [key]: next } as Partial<ReminderPrefs>);
  };

  return (
    <Sheet visible={visible} title="提醒设置" onClose={onClose} maxHeight="90%">
      <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
        <Group
          title="上课提醒"
          footer="按「作息时间」里所选校区的上课时间计算；可多选，每个选项都会发一条通知。"
        >
          <SwitchRow
            icon="alarm-outline"
            title="上课提醒"
            value={reminders.classEnabled}
            onValueChange={(next) => void updateReminders({ classEnabled: next })}
            iconColor={colors.green}
            iconBackground="rgba(52,199,89,0.12)"
          />
          <View style={styles.chipBlock}>
            <View style={styles.chipRow}>
              {CLASS_LEAD_OPTIONS.map((minute) => (
                <CircleChip
                  key={minute}
                  label={String(minute)}
                  selected={reminders.classLeadMinutes.includes(minute)}
                  disabled={!reminders.classEnabled}
                  onPress={() => toggle('classLeadMinutes', minute)}
                  accessibilityLabel={`课前 ${minute} 分钟`}
                />
              ))}
            </View>
            <Text style={styles.chipHint}>
              分钟前提醒 · 已选 {reminders.classLeadMinutes.join(' / ')} 分钟
            </Text>
          </View>
        </Group>

        <Group
          title="考试提醒"
          footer="考试提醒会同时出现在系统通知和「我的 - 消息通知」里。"
        >
          <SwitchRow
            icon="document-text-outline"
            title="考试提醒"
            value={reminders.examEnabled}
            onValueChange={(next) => void updateReminders({ examEnabled: next })}
            iconColor={colors.orange}
            iconBackground="rgba(255,149,0,0.12)"
          />
          <View style={styles.chipBlock}>
            <View style={styles.chipRow}>
              {EXAM_LEAD_OPTIONS.map((day) => (
                <CircleChip
                  key={day}
                  label={String(day)}
                  selected={reminders.examLeadDays.includes(day)}
                  disabled={!reminders.examEnabled}
                  onPress={() => toggle('examLeadDays', day)}
                  accessibilityLabel={`考前 ${day} 天`}
                />
              ))}
            </View>
            <Text style={styles.chipHint}>
              天前提醒 · 已选 {reminders.examLeadDays.join(' / ')} 天
            </Text>
          </View>
        </Group>

        <Group title="前一天晚上" footer="当天晚上提醒明天的课，方便提前准备。">
          <SwitchRow
            icon="moon-outline"
            title="前一天晚上提醒"
            value={reminders.digestEnabled}
            onValueChange={(next) => void updateReminders({ digestEnabled: next })}
            iconColor={colors.indigo}
            iconBackground="rgba(88,86,214,0.12)"
          />
          <Row
            icon="time-outline"
            title="提醒时间"
            value={reminders.digestTime}
            iconColor={colors.purple}
            iconBackground="rgba(175,82,222,0.12)"
            chevron
            onPress={onOpenTimePicker}
          />
        </Group>

        <View style={styles.notice}>
          <Ionicons name="notifications-outline" size={15} color={colors.secondaryLabel} />
          <Text style={styles.noticeText}>
            提醒通过手机应用通知发送；首次开启时系统会询问通知权限。若关闭了系统通知，仍可在「消息通知」里看到提醒内容。
          </Text>
        </View>
      </ScrollView>

      <OptionDialog<string>
        visible={timePickerOpen}
        title="提醒时间"
        message="在这个时间提醒第二天的课；选 00:00 表示当天零点提醒。"
        value={reminders.digestTime}
        options={DIGEST_TIME_OPTIONS.map((time) => ({
          value: time,
          label: time === '00:00' ? '00:00（当天零点）' : time,
        }))}
        onSelect={(next) => {
          onCloseTimePicker();
          void updateReminders({ digestTime: next, digestEnabled: true });
        }}
        onCancel={onCloseTimePicker}
      />
    </Sheet>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    chipBlock: {
      paddingHorizontal: spacing.l,
      paddingVertical: spacing.m,
    },
    chipRow: {
      flexDirection: 'row',
      gap: spacing.m,
    },
    chipCell: {
      flex: 1,
      alignItems: 'center',
    },
    chip: {
      width: 52,
      height: 52,
      borderRadius: 26,
      borderWidth: 1.5,
      borderColor: colors.separator,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipSelected: {
      borderColor: colors.blue,
      backgroundColor: colors.blueSoft,
    },
    chipDisabled: {
      opacity: 0.35,
    },
    chipPressed: {
      opacity: 0.6,
    },
    chipText: {
      fontSize: font.subhead + 2,
      fontWeight: '600',
      color: colors.secondaryLabel,
    },
    chipTextSelected: {
      color: colors.blue,
    },
    chipHint: {
      marginTop: spacing.s,
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      textAlign: 'center',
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
  });
