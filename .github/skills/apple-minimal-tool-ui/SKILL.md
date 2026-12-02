---
name: apple-minimal-tool-ui
description: 构建苹果风（Apple HIG / iOS 26 Liquid Glass）的简约工具类 App 界面。适用于需要「克制、留白、系统色、分组列表、大标题、毛玻璃/液态玻璃」质感的 React Native + Expo 项目；在新增或重构屏幕、Tab 栏、列表、卡片、设置页时使用。
---

# Apple 风简约工具类 UI

## 何时使用

- 新建或重构一个工具类 App 的页面（首页、列表、设置、个人中心、Tab 栏）
- 需要「看起来像 iOS 原生」但不使用原生导航库的场景
- 需要实现 iOS 26 Liquid Glass 底部栏（`expo-glass-effect`）

## 核心原则

1. **内容优先，装饰最少**：没有大面积渐变、没有重投影、没有彩色描边。靠留白和层级建立秩序。
2. **层级来自「分组」而非「边框」**：白色（或二级背景色）的圆角分组块浮在浅灰背景上，组内用 0.5pt 分隔线。
3. **颜色只用于表达状态**：系统蓝 `#007AFF` 是唯一的强调色；其余彩色仅用于图标底板和课程/分类色条。
4. **文字用系统字体**：iOS 默认 San Francisco（不要自定义字体），靠字号与字重建立层级。
5. **动效克制**：只做 200–300ms 的淡入/位移动画，不要弹跳。

## 设计令牌

```
背景           #F2F2F7 （systemGroupedBackground）
卡片/分组       #FFFFFF
主文字         #000000
次文字         rgba(60,60,67,0.6)   （secondaryLabel）
三级文字       rgba(60,60,67,0.3)
分隔线         rgba(60,60,67,0.18)  （hairline 0.5pt）
强调色         #007AFF （systemBlue）
填充色         rgba(120,120,128,0.12)（图标底板 / 输入框）
语义色         #34C759 成功 / #FF9500 警告 / #FF3B30 危险 / #AF52DE 紫 / #30B0C7 青
```

**字号阶梯**（pt，RN 单位一致）

| 用途 | 字号 / 字重 |
| --- | --- |
| 大标题 Large Title | 34 / 700 |
| 标题 2 | 22 / 600 |
| 列表项标题 Headline | 17 / 600 |
| 正文 Body | 17 / 400 |
| 次要文字 Subhead | 15 / 400 |
| 脚注 Footnote | 13 / 400 |
| 说明 Caption | 12 / 400 |

**间距**：8pt 网格（4 / 8 / 12 / 16 / 20 / 24 / 32）。屏幕左右边距固定 **16**，分组圆角 **12–16**，分组之间间距 **24**。

## 布局范式

### 1. 大标题页头
标题在滚动内容里（随内容滚动），左侧大标题，右侧最多 1–2 个 32×32 的圆形图标按钮（浅灰底、蓝色图标）。

### 2. 分组列表（Inset Grouped）
```
[分组说明文字 · 13pt · 灰色 · 左右对齐 16]
┌──────────────────────────────┐  ← 白色，圆角 12–16
│ 图标  标题            值   >  │  ← 行高 ≥ 50
├──────────────────────────────┤  ← 0.5pt 分隔线，左缩进
│ 图标  标题            值   >  │
└──────────────────────────────┘
[分组脚注 · 12pt · 灰色]
```

### 3. 网格工具入口
3 列，每个入口 = 44×44 圆角 12 的浅色底板图标 + 13pt 文字。底板颜色用低饱和浅色（同色系 12% 透明度），图标用对应的系统色。

### 4. 时间轴 / 课程表
左侧时间列（13pt 灰字、右对齐、定宽 56），右侧彩色课程卡片：`borderLeftWidth: 3` + 同色 10% 透明底 + 圆角 12。

### 5. 弹层与提示（**全项目统一，不得再自造**）

新增任何「弹出内容」只能用下面两个组件，不要新写 `Modal` 或 `Alert.alert`：

| 场景 | 组件 | 位置 | 外观 |
| --- | --- | --- | --- |
| 从底部滑出的详情 / 表单 / 列表页 | `components/Sheet.tsx` | `src/components/Sheet.tsx` | 32% 黑遮罩 → 顶部 20 圆角 + 36×5 抓手 → 标题栏（左标题 20pt 粗、右 28 圆形 ×） → 内容（自己内嵌 ScrollView）。`maxWidth 600`、`maxHeight 88%` |
| 居中提示 / 确认（1–2 个按钮） | `components/AlertDialog.tsx` | `src/components/AlertDialog.tsx` | 宽 300、圆角 14、`#FAFAFA`、标题 17pt 粗居中、正文 13pt、底部按钮行 44 高，左取消右高亮 |

- **不要用 `Modal presentationStyle="pageSheet"`**：iOS 上是系统面板，Android / Web 会退化成整屏白页，三端观感不一致。
- **不要用 `Alert.alert`**：`react-native-web` 上是空实现，网页预览里点了完全没反应。
- 只做选择列表（如南北校区）时用 `components/OptionDialog.tsx`，尺寸与 `AlertDialog` 保持一致。

## Liquid Glass（iOS 26）

```tsx
import { GlassView, isLiquidGlassAvailable, isGlassEffectAPIAvailable } from 'expo-glass-effect';

const canUseGlass =
  Platform.OS === 'ios' &&
  isLiquidGlassAvailable() &&
  isGlassEffectAPIAvailable();
```

规则：

- **只在 iOS 26+ 使用**，其它平台必须降级：iOS 15–25 用 `expo-blur` 的 `BlurView`（`tint="systemChromeMaterial"`），Android/Web 用 `rgba(255,255,255,0.9)` 实底 + 0.5pt 描边。
- **玻璃容器自身必须透明**：不要再给外层 `View` 加白色背景或描边，否则会盖掉玻璃质感，看起来就是一块普通白卡片。
- 玻璃**只用在浮动层**：底部 Tab 栏、顶部工具条、悬浮操作按钮。不要用在大面积卡片上。
- 浮动 Tab 栏形态：`position:absolute` + 左右 16 边距 + 底部安全区 + 高度 58 + 圆角 999；页面内容 `paddingBottom ≥ 120`。
- **不要对 `GlassView` 或其父级设置 `opacity < 1`**（Apple 明确不建议，会让玻璃失效）；需要淡入时切换 `glassEffectStyle` 与 `'none'`。
- 玻璃上不要叠加强阴影或彩色描边。

## 选中气泡（Tab 指示器）

iOS 26 的 Tab 栏选中态是**一块会滑动的玻璃胶囊**，不是简单的图标变色。实现要点：

```tsx
// 1. 测量底栏宽度，算出每个 Tab 的步长
const [barWidth, setBarWidth] = useState(0);
const tabWidth = barWidth / TABS.length;

// 2. 用一个 Animated.Value 承载位移，弹簧过渡（不要用 timing，气泡感来自 spring）
useEffect(() => {
  if (!tabWidth) return;
  Animated.spring(translateX, {
    toValue: activeIndex * tabWidth,
    useNativeDriver: true,
    damping: 16,
    stiffness: 190,
    mass: 0.75,
  }).start();
}, [activeIndex, tabWidth]);

// 3. 胶囊放在 tabRow 最前面（zIndex 在图标之下），宽度 = 步长 - 10
<Animated.View
  pointerEvents="none"
  style={[styles.indicator, { width: tabWidth - 10, transform: [{ translateX }] }]}
>
  {canUseGlass ? <GlassView glassEffectStyle="regular" isInteractive style={StyleSheet.absoluteFill} />
               : <View style={styles.fallbackPill} />}
</Animated.View>
```

- 拖动切换：在底栏上挂 `PanResponder`，`onMoveShouldSetPanResponder` 要求 `|dx| > 10 && |dx| > |dy|`；用 `Math.round(dx / tabWidth)` 换算目标下标，不要用绝对坐标（避免 `measureInWindow` 的跨平台差异）。
- 胶囊高度 = 栏高 − 12，圆角 = 高度 / 2。

## 检查清单

- [ ] 背景 `#F2F2F7`，卡片纯白，无渐变、无重投影
- [ ] 只有系统蓝作为交互强调色
- [ ] 左右边距 16，间距为 8 的倍数
- [ ] 分隔线为 hairline 且不与分组左右边界齐平
- [ ] 可点击行都有 `accessibilityRole`，且点击态有透明度/缩放反馈
- [ ] 液态玻璃三端都有降级方案
- [ ] 长文案不写死宽度，`numberOfLines` 处理截断
