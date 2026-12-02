This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## 登录与同步（强制）

教务系统的登录**只能在 WebView 里由用户自己完成**，不要在 App 里做账号密码表单：

- 登录页：`src/components/WebLoginSheet.tsx`（提示用户勾选「7 天免登录」）
- 抓数据：`src/services/webviewSync.ts` 注入脚本，同源 `fetch(..., {credentials:'include'})`
- 复用会话：`src/components/SessionSync.tsx`（隐藏 WebView，靠 `campus.syncRequest` 触发）
- 会话失效回报 `not-logged-in` → 手动同步弹登录页，自动同步提示 + `notifyNow()`
- 自动同步 = **上午 / 下午首次打开 App 各同步一次**（`isSameHalfDay(lastSyncAt, now)`，上午 00:00–11:59、下午 12:00–23:59），不做凌晨定时
- 登录页文案：初次用教学提示（输入账密 + 建议 7 天免登录 → 没反应点「读取信息」）；
  已登录过才显示真正的错误文案；清除缓存后回到「初次」状态（`experienced = Boolean(data)`）
- 「清理缓存」= 清本地数据 + **清 WebView Cookie**（`src/services/cookieStore.ts`，
  Web 端是 `cookieStore.web.ts` 空实现），否则清完再打开还是已登录

不要自己去解滑拼图/验证码，也不要高频重试——学校会冻结 IP（见 `docs/eams-api.md`）。

### 页面级贴查询（如空闲教室）

不是「打开就有静态表」的数据，走通用 WebView 任务通道，不要在 RN 里手搓 Cookie：

- `campus.runWebTask(script, timeoutMs)` → `{ ok, data, error }`，脚本在隐藏 WebView 里同源 fetch 后 `postMessage`
- 脚本与解析集中在 `src/services/classroomApi.ts`，界面在 `src/components/ClassroomSheet.tsx`
- 查询**必须节流**（两次请求间隔 ≥1.2s，请求中禁用按钮）：太快会返回「请不要过快点点击」
- 新的这类接口先读 `docs/eams-api.md` 的对应小节，那里的坑（project 预热、只能按周查、pageNo 翻页）都是实测过的

### 信息门户数据（如学校通知）

门户 `portal.chd.edu.cn` 与教务是两套会话，但共用同一个 CAS。接口清单见 `docs/portal-api.md`。

- 复用同一条任务通道，只是要传第三个参数指定站点：
  `campus.runWebTask(script, 25000, PORTAL_NOTICE_URL)`
- 脚本与解析在 `src/services/portalApi.ts`，界面在 `src/components/NoticeSheet.tsx`
- 列表接口分页参数是 **`pageNumber`**（不是 pageNo），且要带 `LMDM=ALL_LMDM`
- **只取列表精简字段，正文单独按 `GGDM` 取**：整页正文上百 KB，一次性过桥会让界面卡住
- 调试时**不要反复登录**：多处客户端登录会让 CAS 冻结账号约 3 分钟

## 导航

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## UI 一致性（强制）

任何「弹出内容」只能用项目里已有的两个组件，不要新写 `Modal`：

- **底部弹层**（详情 / 表单 / 列表页）→ `src/components/Sheet.tsx`（`<Sheet visible title onClose>` + 内嵌 `ScrollView`）
- **居中提示 / 确认**（1–2 个按钮）→ `src/components/AlertDialog.tsx`（`actions: [{ label, tone, onPress }]`）
- 单选列表 → `src/components/OptionDialog.tsx`

禁止使用：
- `Modal presentationStyle="pageSheet"` —— Android / Web 会退化成整屏白页，与 iOS 观感不一致。
- `Alert.alert` —— `react-native-web` 上不生效，网页预览里点了没反应。

新增界面时先对照 `.github/skills/apple-minimal-tool-ui/SKILL.md` 的「弹层与提示」一节。

### 深色外观（强制）

主题有两套调色板（`lightColors` / `darkColors`，见 `src/theme.ts`），当前生效的一套通过
`useTheme()`（`src/state/ThemeContext.tsx`）取。所以：

- **样式必须写成工厂函数**，不能在模块顶层 `StyleSheet.create`，否则颜色会在 import 时固定住，切不了主题：

  ```tsx
  const createStyles = (colors: Palette) => StyleSheet.create({ ... });

  export function Foo() {
    const { colors } = useTheme();          // 只在需要内联颜色时才取
    const styles = useThemedStyles(createStyles);
  }
  ```

- 不要把颜色写死成 `#FFFFFF` / `rgba(0,0,0,...)`；用调色板里的语义键
  （`card` / `label` / `secondaryLabel` / `separator` / `fill` / `overlay` / `dialog` / `tabBarBackdrop` …）。
- 图标底板那类半透明品牌色（如 `rgba(52,199,89,0.12)`）在深浅色下都成立，可以保留常量。
- 用户的偏好（跟随系统 / 浅色 / 深色）存在 `chutool:theme`，在「我的 - 通用设置 - 深色外观」里切换。
