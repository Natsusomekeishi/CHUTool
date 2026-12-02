import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useTheme, useThemedStyles } from '../state/ThemeContext';
import { font, spacing, type Palette } from '../theme';

export type DialogOption<T extends string> = {
  value: T;
  label: string;
  hint?: string;
};

/**
 * Apple 风格的选择弹窗（警告框样式的列表）。
 * 不用 Alert.alert：react-native-web 上它是空实现，网页预览里点了没反应。
 */
export function OptionDialog<T extends string>({
  visible,
  title,
  message,
  options,
  value,
  onSelect,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message?: string;
  options: DialogOption<T>[];
  value: T;
  onSelect: (next: T) => void;
  onCancel: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { height: windowHeight } = useWindowDimensions();
  /** 选项很多（如教学楼列表）时只占屏幕一半高，标题与「取消」始终可见 */
  const listMaxHeight = Math.max(180, Math.min(380, windowHeight * 0.45));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.overlay} onPress={onCancel}>
        <Pressable style={styles.card} onPress={() => undefined}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            {message ? <Text style={styles.message}>{message}</Text> : null}
          </View>

          <ScrollView
            style={{ maxHeight: listMaxHeight }}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator
            bounces={false}
          >
            {options.map((option) => {
              const active = option.value === value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => onSelect(option.value)}
                  style={({ pressed }) => [styles.option, pressed && styles.pressed]}
                >
                  <View style={styles.optionText}>
                    <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>
                      {option.label}
                    </Text>
                    {option.hint ? <Text style={styles.optionHint}>{option.hint}</Text> : null}
                  </View>
                  {active ? <Ionicons name="checkmark" size={18} color={colors.blue} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="取消"
            onPress={onCancel}
            style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
          >
            <Text style={styles.cancelText}>取消</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: colors.overlay,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.xxl,
    },
    card: {
      width: '100%',
      maxWidth: 320,
      borderRadius: 14,
      backgroundColor: colors.dialog,
      overflow: 'hidden',
    },
    header: {
      paddingHorizontal: spacing.l,
      paddingTop: spacing.l,
      paddingBottom: spacing.m,
      gap: 4,
      alignItems: 'center',
    },
    title: {
      fontSize: font.headline,
      fontWeight: '600',
      color: colors.label,
      textAlign: 'center',
    },
    message: {
      fontSize: font.footnote - 0.5,
      lineHeight: 18,
      color: colors.secondaryLabel,
      textAlign: 'center',
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 52,
      paddingHorizontal: spacing.l,
      paddingVertical: spacing.s,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    optionText: {
      flex: 1,
      gap: 2,
    },
    listContent: {
      flexGrow: 0,
    },
    optionLabel: {
      fontSize: font.body,
      color: colors.label,
    },
    optionLabelActive: {
      color: colors.blue,
      fontWeight: '600',
    },
    optionHint: {
      fontSize: font.caption,
      color: colors.secondaryLabel,
      lineHeight: 16,
    },
    cancel: {
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    cancelText: {
      fontSize: font.body,
      fontWeight: '600',
      color: colors.blue,
    },
    pressed: {
      backgroundColor: colors.fill,
    },
  });
