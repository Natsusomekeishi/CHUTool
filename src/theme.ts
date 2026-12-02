import { StyleSheet, type ViewStyle } from 'react-native';

/**
 * 设计令牌 —— 参照 Apple HIG / iOS 26 Liquid Glass。
 * 设计规范见 .github/skills/apple-minimal-tool-ui/SKILL.md
 *
 * 深色模式：`lightColors` / `darkColors` 是同构的两套调色板，运行时通过
 * `useTheme()`（见 `src/state/ThemeContext.tsx`）取当前生效的那一套。
 *
 * ⚠️ 组件里的样式必须写成
 *   `const createStyles = (colors: Palette) => StyleSheet.create({ ... })`
 * 然后在组件内 `const styles = useThemedStyles(createStyles)`。
 * 不能在模块顶层直接 `StyleSheet.create` —— 那样颜色会在 import 时被固定住，切不了主题。
 */

export const lightColors = {
  /** systemGroupedBackground */
  background: '#F2F2F7',
  /** 分组卡片 */
  card: '#FFFFFF',
  /** 图标底板、输入框等二级填充 */
  fill: 'rgba(120,120,128,0.12)',
  fillStrong: 'rgba(120,120,128,0.2)',

  label: '#000000',
  secondaryLabel: 'rgba(60,60,67,0.6)',
  tertiaryLabel: 'rgba(60,60,67,0.3)',
  separator: 'rgba(60,60,67,0.18)',
  border: 'rgba(0,0,0,0.06)',

  /** systemBlue —— 唯一强调色 */
  blue: '#007AFF',
  blueSoft: 'rgba(0,122,255,0.12)',
  indigo: '#5856D6',
  purple: '#AF52DE',
  pink: '#FF2D55',
  red: '#FF3B30',
  orange: '#FF9500',
  green: '#34C759',
  teal: '#30B0C7',
  gray: '#8E8E93',

  /** 弹层遮罩 */
  overlay: 'rgba(0,0,0,0.32)',
  /** 抓手 / 圆形关闭按钮里的图标 */
  grabber: 'rgba(60,60,67,0.3)',
  /** 强调色底上的文字 */
  onAccent: '#FFFFFF',
  /** 居中提示框表面 */
  dialog: '#FAFAFA',

  /** 浮动 Tab 栏：半透明底 / 高频实底 / 选中指示器 */
  tabBarSolid: 'rgba(255,255,255,0.6)',
  tabBarBackdrop: 'rgba(255,255,255,0.94)',
  indicator: 'rgba(255,255,255,0.95)',

  /** iOS 风格开关：轨道关/开、旋钮、旋钮投影 */
  switchTrackOff: 'rgba(120,120,128,0.16)',
  switchTrackOn: 'rgba(52,199,89,1)',
  switchKnob: '#FFFFFF',
  switchKnobShadow: 'rgba(0,0,0,0.15)',
};

export type Palette = typeof lightColors;

export const darkColors: Palette = {
  background: '#000000',
  card: '#1C1C1E',
  fill: 'rgba(120,120,128,0.24)',
  fillStrong: 'rgba(120,120,128,0.4)',

  label: '#FFFFFF',
  secondaryLabel: 'rgba(235,235,245,0.6)',
  tertiaryLabel: 'rgba(235,235,245,0.3)',
  separator: 'rgba(84,84,88,0.65)',
  border: 'rgba(255,255,255,0.08)',

  blue: '#0A84FF',
  blueSoft: 'rgba(10,132,255,0.16)',
  indigo: '#5E5CE6',
  purple: '#BF5AF2',
  pink: '#FF375F',
  red: '#FF453A',
  orange: '#FF9F0A',
  green: '#30D158',
  teal: '#40C8E0',
  gray: '#8E8E93',

  overlay: 'rgba(0,0,0,0.5)',
  grabber: 'rgba(235,235,245,0.3)',
  onAccent: '#FFFFFF',
  dialog: '#1C1C1E',

  tabBarSolid: 'rgba(28,28,30,0.6)',
  tabBarBackdrop: 'rgba(28,28,30,0.94)',
  indicator: 'rgba(99,99,102,0.9)',

  switchTrackOff: 'rgba(120,120,128,0.32)',
  switchTrackOn: 'rgba(48,209,88,1)',
  switchKnob: '#FFFFFF',
  switchKnobShadow: 'rgba(0,0,0,0.4)',
};

/**
 * 浅色基准调色板。
 * 只用于不随主题变化的地方（例如工具图标的品牌色、写死 rgba 的图标底板）。
 */
export const colors = lightColors;

export const font = {
  largeTitle: 34,
  title2: 22,
  headline: 17,
  body: 17,
  subhead: 15,
  footnote: 13,
  caption: 12,
  tab: 10,
} as const;

export const spacing = {
  x: 4,
  s: 8,
  m: 12,
  l: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  group: 14,
  card: 16,
  tile: 12,
  icon: 10,
  pill: 999,
} as const;

export const hairline = StyleSheet.hairlineWidth;

/** Apple 风格只用很轻的投影，主要用于浮动 Tab 栏 */
export const floatingShadow: ViewStyle = {
  shadowColor: '#000000',
  shadowOpacity: 0.08,
  shadowRadius: 20,
  shadowOffset: { width: 0, height: 8 },
  elevation: 6,
};
