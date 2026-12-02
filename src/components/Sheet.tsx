import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme, useThemedStyles } from '../state/ThemeContext';
import { font, spacing, type Palette } from '../theme';

/** 网页预览没有原生动画模块，只能用 JS 驱动 */
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * 统一的底部弹层（sheet）。
 *
 * 全 App 的「弹出新页面」都用它：课程详情、同步数据、成绩单、考试安排、提醒设置等。
 * 不用 `presentationStyle="pageSheet"`：那个在 iOS 上像系统面板，但在 Android / Web
 * 会退化成整屏白色页面，三端观感不一致。
 *
 * 外观约定：遮罩 → 顶部 20 圆角 + 抓手 → 可选标题栏（左标题右关闭） → 内容。
 *
 * 动画：白色面板从底部滑上来，同时遮罩由透明渐渐变暗（不是整块黑色跟着滑上来）。
 * 所以这里不用 Modal 自带的 `animationType="slide"`，而是自己用 Animated 分开控制。
 */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  maxWidth = 600,
  maxHeight = '88%',
  contentStyle,
}: {
  visible: boolean;
  title?: string;
  onClose: () => void;
  /** 内容自己负责滚动（内层放 ScrollView / FlatList） */
  children: ReactNode;
  maxWidth?: number;
  maxHeight?: number | `${number}%`;
  contentStyle?: object;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { height: windowHeight } = useWindowDimensions();

  /** 0 = 收起，1 = 展开；遮罩透明度与面板位移都由它推出来 */
  const [progress] = useState(() => new Animated.Value(visible ? 1 : 0));
  /** 关闭动画播完之前保持挂载，否则 Modal 会瞬间消失 */
  const [alive, setAlive] = useState(visible);
  /**
   * 动画结束后把 transform 去掉。
   *
   * 内层如果嵌了 WebView（登录页 / 内置浏览器），Android 上「被位移的父容器」会让 WebView
   * 出现白屏、输入框点不动、页面滑不动——看起来就是「一打开登录页就卡死」。
   * 所以开完就把 transform 摘掉，平时只留静态布局。
   */
  const [settled, setSettled] = useState(visible);
  const openRef = useRef(visible);

  useEffect(() => {
    openRef.current = visible;
  }, [visible]);

  useEffect(() => {
    if (visible) {
      if (!alive) {
        // 先挂上，下一轮再播入场动画
        const timer = setTimeout(() => setAlive(true), 0);
        return () => clearTimeout(timer);
      }
      Animated.timing(progress, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start(({ finished }) => {
        if (finished && openRef.current) setSettled(true);
      });
      return;
    }

    Animated.timing(progress, {
      toValue: 0,
      duration: 200,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start(({ finished }) => {
      // 关闭开始就把 transform 摘掉：中途被打断（又被打开）也不会卡在动画层
      setSettled(false);
      // 期间又被打开的话不要卸载
      if (finished && !openRef.current) setAlive(false);
    });
  }, [visible, alive, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [windowHeight, 0],
  });

  return (
    <Modal visible={alive} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.overlay}>
        {/* 遮罩：只淡入淡出，不跟着面板滑动 */}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: colors.overlay, opacity: progress },
          ]}
        />

        {/* 点空白处关闭 */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />

        <Animated.View
          style={[
            styles.sheet,
            {
              maxWidth,
              maxHeight,
              paddingBottom: insets.bottom + spacing.m,
            },
            settled ? null : { transform: [{ translateY }] },
          ]}
        >
          <View style={styles.grabber} />

          <View style={[styles.header, !title && styles.headerCompact]}>
            {title ? (
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭"
              onPress={onClose}
              hitSlop={8}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={15} color={colors.secondaryLabel} />
            </Pressable>
          </View>

          <View style={[styles.content, contentStyle]}>{children}</View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    sheet: {
      width: '100%',
      alignSelf: 'center',
      backgroundColor: colors.background,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      paddingTop: spacing.s,
      paddingHorizontal: spacing.l,
    },
    grabber: {
      alignSelf: 'center',
      width: 36,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.grabber,
      marginBottom: spacing.m,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.m,
      marginBottom: spacing.s,
      paddingHorizontal: 2,
    },
    headerCompact: {
      justifyContent: 'flex-end',
      marginBottom: 0,
    },
    title: {
      flex: 1,
      fontSize: font.headline + 4,
      fontWeight: '700',
      color: colors.label,
      letterSpacing: -0.2,
    },
    close: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.fill,
    },
    content: {
      flexShrink: 1,
    },
    pressed: {
      opacity: 0.6,
    },
  });
