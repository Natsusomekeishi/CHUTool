import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '../state/ThemeContext';
import { font, spacing, type Palette } from '../theme';

export type AlertAction = {
  label: string;
  /** 默认加粗蓝色；cancel 不加粗；destructive 红色 */
  tone?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

/**
 * 居中提示框（Apple alert）。
 *
 * 全 App 的「弹一个提示 / 确认」都用它，不要再用 `Alert.alert`
 * —— react-native-web 上它是空实现，网页预览里点了没反应。
 *
 * 1 个按钮 = 整宽；2 个按钮 = 左右平分，左取消右确认。
 */
export function AlertDialog({
  visible,
  title,
  message,
  actions,
  onDismiss,
}: {
  visible: boolean;
  title: string;
  message?: ReactNode;
  /** 从左到右排列，最后一个是最高亮的按钮 */
  actions: AlertAction[];
  onDismiss?: () => void;
}) {
  const styles = useThemedStyles(createStyles);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.content}>
            <Text style={styles.title}>{title}</Text>
            {message ? <Text style={styles.message}>{message}</Text> : null}
          </View>

          <View style={styles.actions}>
            {actions.map((action, index) => (
              <View key={action.label} style={styles.actionWrap}>
                {index > 0 ? <View style={styles.divider} /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  onPress={action.onPress}
                  style={({ pressed }) => [styles.action, pressed && styles.pressed]}
                >
                  <Text
                    style={[
                      styles.actionText,
                      action.tone === 'cancel' && styles.actionCancel,
                      action.tone === 'destructive' && styles.actionDestructive,
                      (!action.tone || action.tone === 'default') && styles.actionDefault,
                    ]}
                  >
                    {action.label}
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      </View>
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
      maxWidth: 300,
      borderRadius: 14,
      backgroundColor: colors.dialog,
      overflow: 'hidden',
    },
    content: {
      paddingHorizontal: spacing.l,
      paddingTop: spacing.xl,
      paddingBottom: spacing.l,
      gap: spacing.s,
    },
    title: {
      fontSize: font.headline,
      fontWeight: '600',
      color: colors.label,
      textAlign: 'center',
    },
    message: {
      fontSize: font.footnote,
      lineHeight: 19,
      color: colors.label,
      textAlign: 'center',
    },
    actions: {
      flexDirection: 'row',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    actionWrap: {
      flex: 1,
      flexDirection: 'row',
    },
    action: {
      flex: 1,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    divider: {
      width: StyleSheet.hairlineWidth,
      backgroundColor: colors.separator,
    },
    actionText: {
      fontSize: font.headline - 0.5,
      color: colors.blue,
    },
    actionDefault: {
      fontWeight: '600',
    },
    actionCancel: {
      fontWeight: '400',
    },
    actionDestructive: {
      fontWeight: '600',
      color: colors.red,
    },
    pressed: {
      opacity: 0.55,
    },
  });
