import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Children, Fragment } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { IosSwitch } from './IosSwitch';
import { useTheme, useThemedStyles } from '../state/ThemeContext';
import { font, hairline, radius, spacing, type Palette } from '../theme';

type GroupProps = {
  title?: string;
  footer?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** iOS 的 Inset Grouped 列表：浅灰标题 + 白色圆角块 + 0.5pt 分隔线 */
export function Group({ title, footer, children, style }: GroupProps) {
  const styles = useThemedStyles(createStyles);
  const items = Children.toArray(children);

  return (
    <View style={[styles.group, style]}>
      {title ? <Text style={styles.groupTitle}>{title}</Text> : null}
      <View style={styles.card}>
        {items.map((child, index) => (
          <Fragment key={index}>
            {child}
            {index < items.length - 1 ? <View style={styles.separator} /> : null}
          </Fragment>
        ))}
      </View>
      {footer ? <Text style={styles.groupFooter}>{footer}</Text> : null}
    </View>
  );
}

type RowProps = {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  iconBackground?: string;
  value?: string;
  badge?: string;
  chevron?: boolean;
  right?: ReactNode;
  onPress?: () => void;
};

/** 分组列表中的一行；有 onPress 时自动变成可点击行 */
export function Row({
  title,
  subtitle,
  icon,
  iconColor,
  iconBackground,
  value,
  badge,
  chevron = false,
  right,
  onPress,
}: RowProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const content = (
    <>
      {icon ? (
        <View
          style={[styles.rowIcon, { backgroundColor: iconBackground ?? colors.fill }]}
        >
          <Ionicons name={icon} size={17} color={iconColor ?? colors.blue} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        {subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {right}
      {chevron ? (
        <Ionicons
          name="chevron-forward"
          size={15}
          color={colors.tertiaryLabel}
          style={styles.chevron}
        />
      ) : null}
    </>
  );

  if (!onPress) {
    return <View style={styles.row}>{content}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}，${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      {content}
    </Pressable>
  );
}

/** 行内开关（用于设置项） */
export function SwitchRow({
  title,
  subtitle,
  icon,
  iconColor,
  iconBackground,
  value,
  onValueChange,
}: {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  iconBackground?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  return (
    <Row
      title={title}
      subtitle={subtitle}
      icon={icon}
      iconColor={iconColor}
      iconBackground={iconBackground}
      right={
        <IosSwitch value={value} onValueChange={onValueChange} accessibilityLabel={title} />
      }
    />
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    group: {
      marginBottom: spacing.xxl,
    },
    groupTitle: {
      fontSize: font.footnote,
      color: colors.secondaryLabel,
      marginLeft: spacing.l,
      marginBottom: spacing.s,
    },
    groupFooter: {
      fontSize: font.caption,
      color: colors.secondaryLabel,
      marginTop: spacing.s,
      marginLeft: spacing.l,
      marginRight: spacing.l,
      lineHeight: 16,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.group,
      overflow: 'hidden',
    },
    separator: {
      height: hairline,
      backgroundColor: colors.separator,
      marginLeft: spacing.l,
    },
    row: {
      minHeight: 50,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.l,
      paddingVertical: spacing.m,
      gap: spacing.m,
    },
    rowPressed: {
      backgroundColor: colors.fill,
    },
    rowIcon: {
      width: 30,
      height: 30,
      borderRadius: radius.icon,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowText: {
      flex: 1,
    },
    rowTitle: {
      fontSize: font.headline,
      color: colors.label,
      letterSpacing: -0.2,
    },
    rowSubtitle: {
      fontSize: font.caption + 0.5,
      color: colors.secondaryLabel,
      marginTop: 2,
    },
    rowValue: {
      fontSize: font.subhead,
      color: colors.secondaryLabel,
    },
    badge: {
      backgroundColor: colors.red,
      borderRadius: radius.pill,
      minWidth: 20,
      paddingHorizontal: 6,
      paddingVertical: 1.5,
      alignItems: 'center',
    },
    badgeText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '600',
    },
    chevron: {
      marginLeft: -spacing.s,
    },
  });
