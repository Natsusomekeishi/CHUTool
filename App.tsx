import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReminderBridge } from './src/components/ReminderBridge';
import { SessionSync } from './src/components/SessionSync';
import { VerificationHost } from './src/components/VerificationHost';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { TimetableScreen } from './src/screens/TimetableScreen';
import { ToolsScreen } from './src/screens/ToolsScreen';
import { CampusProvider } from './src/state/CampusContext';
import { SettingsProvider } from './src/state/SettingsContext';
import { ThemeProvider, useTheme, useThemedStyles } from './src/state/ThemeContext';
import { floatingShadow, font, radius, spacing, type Palette } from './src/theme';

type TabKey = 'timetable' | 'tools' | 'profile';

type TabConfig = {
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
};

const TABS: TabConfig[] = [
  { key: 'timetable', label: '课表', icon: 'calendar-outline', activeIcon: 'calendar' },
  { key: 'tools', label: '小工具', icon: 'grid-outline', activeIcon: 'grid' },
  { key: 'profile', label: '我的', icon: 'person-outline', activeIcon: 'person' },
];

const INDICATOR_INSET = 5;

/**
 * iOS 26 起可用原生液态玻璃；其它平台降级为毛玻璃 / 半透明实底。
 * 见 .github/skills/apple-minimal-tool-ui/SKILL.md
 */
const canUseLiquidGlass = (() => {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
})();

export default function App() {
  return (
    <ThemeProvider>
      <SettingsProvider>
        <CampusProvider>
          <SafeAreaProvider>
            <AppStatusBar />
            <AppShell />
          </SafeAreaProvider>
        </CampusProvider>
      </SettingsProvider>
    </ThemeProvider>
  );
}

/** 状态栏文字颜色跟着主题走（深色外观下变成浅色文字） */
function AppStatusBar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />;
}

function AppShell() {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [activeTab, setActiveTab] = useState<TabKey>('timetable');

  const handleChange = (key: TabKey) => {
    if (key === activeTab) return;
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => undefined);
    }
    setActiveTab(key);
  };

  return (
    <View style={styles.root}>
      <View style={styles.content}>
        {activeTab === 'timetable' ? <TimetableScreen /> : null}
        {activeTab === 'tools' ? <ToolsScreen /> : null}
        {activeTab === 'profile' ? (
          <ProfileScreen onOpenTimetable={() => handleChange('timetable')} />
        ) : null}
      </View>
      <TabBar activeTab={activeTab} onChange={handleChange} />
      <ReminderBridge />
      <SessionSync />
      <VerificationHost />
    </View>
  );
}

function TabBar({ activeTab, onChange }: { activeTab: TabKey; onChange: (key: TabKey) => void }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const insets = useSafeAreaInsets();
  const [barWidth, setBarWidth] = useState(0);
  const widthRef = useRef(0);
  const startIndexRef = useRef(0);
  const translateX = useRef(new Animated.Value(0)).current;

  const activeIndex = Math.max(
    0,
    TABS.findIndex((tab) => tab.key === activeTab)
  );
  const tabWidth = barWidth > 0 ? barWidth / TABS.length : 0;

  // 最新状态放进 ref，供只创建一次的 PanResponder 读取
  const activeRef = useRef<TabKey>(activeTab);
  activeRef.current = activeTab;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  // 选中气泡：弹簧动画横向滑动到目标 Tab
  useEffect(() => {
    if (!tabWidth) return;
    Animated.spring(translateX, {
      toValue: activeIndex * tabWidth,
      useNativeDriver: true,
      damping: 16,
      stiffness: 190,
      mass: 0.75,
    }).start();
  }, [activeIndex, tabWidth, translateX]);

  // 在底栏上左右拖动即可连续切换 Tab（像原生 Tab Bar 一样）
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > 10 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderGrant: () => {
        startIndexRef.current = Math.max(
          0,
          TABS.findIndex((tab) => tab.key === activeRef.current)
        );
      },
      onPanResponderMove: (_, gesture) => {
        const width = widthRef.current;
        if (!width) return;
        const step = width / TABS.length;
        const delta = Math.round(gesture.dx / step);
        const nextIndex = Math.min(TABS.length - 1, Math.max(0, startIndexRef.current + delta));
        const nextKey = TABS[nextIndex].key;
        if (nextKey !== activeRef.current) {
          changeRef.current(nextKey);
        }
      },
    })
  ).current;

  return (
    <View
      style={[styles.tabBarWrap, { bottom: Math.max(insets.bottom, spacing.m) }]}
      pointerEvents="box-none"
    >
      <View style={[styles.tabBar, !canUseLiquidGlass && styles.tabBarSolid]}>
        <TabBackdrop />
        <View
          style={styles.tabRow}
          onLayout={(event) => {
            const { width } = event.nativeEvent.layout;
            widthRef.current = width;
            setBarWidth(width);
          }}
          {...responder.panHandlers}
        >
          {tabWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.indicator,
                {
                  width: Math.max(44, tabWidth - INDICATOR_INSET * 2),
                  transform: [{ translateX }],
                },
              ]}
            >
              <TabIndicatorFill />
            </Animated.View>
          ) : null}

          {TABS.map((tab) => {
            const active = tab.key === activeTab;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={tab.label}
                onPress={() => onChange(tab.key)}
                style={({ pressed }) => [styles.tabItem, pressed && styles.tabItemPressed]}
              >
                <Ionicons
                  name={active ? tab.activeIcon : tab.icon}
                  size={21}
                  color={active ? colors.blue : colors.gray}
                />
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** 气泡内部填充：iOS 26 用 clear 液态玻璃，其它平台用半透明胶囊 */
function TabIndicatorFill() {
  const { colors, scheme } = useTheme();
  const styles = useThemedStyles(createStyles);

  if (canUseLiquidGlass) {
    return (
      <GlassView
        glassEffectStyle="regular"
        tintColor={scheme === 'dark' ? 'rgba(120,120,128,0.4)' : 'rgba(255,255,255,0.45)'}
        isInteractive
        style={StyleSheet.absoluteFill}
      />
    );
  }
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        styles.indicatorFallback,
        Platform.OS === 'web' && scheme === 'dark' ? styles.indicatorDark : null,
      ]}
    />
  );
}

/** 底部栏背景：iOS 26 液态玻璃 → iOS 毛玻璃 → Android/Web 半透明实底 */
function TabBackdrop() {
  const { scheme } = useTheme();
  const styles = useThemedStyles(createStyles);

  if (canUseLiquidGlass) {
    return <GlassView glassEffectStyle="regular" style={StyleSheet.absoluteFill} />;
  }
  if (Platform.OS === 'android') {
    return <View style={[StyleSheet.absoluteFill, styles.solidBackdrop]} />;
  }
  return (
    <BlurView
      intensity={80}
      tint={scheme === 'dark' ? 'dark' : 'light'}
      style={StyleSheet.absoluteFill}
      blurMethod="dimezisBlurViewSdk31Plus"
    />
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flex: 1,
    },
    tabBarWrap: {
      position: 'absolute',
      left: spacing.l,
      right: spacing.l,
      alignItems: 'center',
    },
    tabBar: {
      width: '100%',
      maxWidth: 600,
      height: 58,
      borderRadius: radius.pill,
      overflow: 'hidden',
      // 液态玻璃版本不加任何底色/描边，否则会把玻璃质感盖掉
      backgroundColor: 'transparent',
      ...floatingShadow,
    },
    tabBarSolid: {
      backgroundColor: colors.tabBarSolid,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    solidBackdrop: {
      backgroundColor: colors.tabBarBackdrop,
    },
    tabRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
    },
    indicator: {
      position: 'absolute',
      left: INDICATOR_INSET,
      top: INDICATOR_INSET + 1,
      height: 46,
      borderRadius: 23,
      overflow: 'hidden',
    },
    indicatorFallback: {
      backgroundColor: colors.indicator,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    indicatorDark: {
      backgroundColor: 'rgba(120,120,128,0.46)',
    },
    tabItem: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      height: '100%',
      gap: 2,
    },
    tabItemPressed: {
      opacity: 0.55,
    },
    tabLabel: {
      fontSize: font.tab,
      fontWeight: '500',
      color: colors.gray,
    },
    tabLabelActive: {
      color: colors.blue,
      fontWeight: '600',
    },
  });
