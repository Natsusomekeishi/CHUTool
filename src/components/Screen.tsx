import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemedStyles } from '../state/ThemeContext';
import { font, spacing, type Palette } from '../theme';

type ScreenProps = {
  /** 大标题 */
  title: string;
  /** 大标题下的说明（可选） */
  subtitle?: string;
  /** 页头右侧按钮，建议 32×32 圆形 */
  headerRight?: ReactNode;
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
};

/** 页面容器：大标题页头 + 可滚动内容 + 顶部安全区 + 底部为浮动 Tab 栏留白 */
export function Screen({ title, subtitle, headerRight, children, contentStyle }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);
  /** 用 useState 初始值持有动画值：ref.current 在渲染期读取会被 react-hooks/refs 判为违规 */
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 220,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [opacity]);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + spacing.s,
          paddingBottom: 120 + insets.bottom,
        },
        contentStyle,
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Animated.View style={{ opacity, width: '100%' }}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          {headerRight}
        </View>
        {children}
      </Animated.View>
    </ScrollView>
  );
}

/** 页头右侧的圆形图标按钮 */
export function HeaderButton({
  onPress,
  children,
  accessibilityLabel,
}: {
  onPress: () => void;
  children: ReactNode;
  accessibilityLabel: string;
}) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.headerButton, pressed && styles.headerButtonPressed]}
      hitSlop={8}
    >
      {children}
    </Pressable>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    scroll: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.l,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.m,
      marginBottom: spacing.xl,
    },
    headerText: {
      flex: 1,
    },
    title: {
      fontSize: font.largeTitle,
      fontWeight: '700',
      color: colors.label,
      letterSpacing: 0.4,
    },
    subtitle: {
      marginTop: spacing.x,
      fontSize: font.footnote,
      color: colors.secondaryLabel,
    },
    headerButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.fill,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: spacing.s,
    },
    headerButtonPressed: {
      opacity: 0.6,
    },
  });
