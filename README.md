# 霓裳助手 · CHUTool

面向**长安大学**学生的跨平台校园工具 App。一份 TypeScript 代码，同时运行在 iOS、Android 与 Web。

- 应用名：霓裳助手
- 开发代号：CHUTool
- 技术栈：Expo SDK 58 · React Native 0.88 · React 19 · TypeScript 6
- 设计规范：`.github/skills/apple-minimal-tool-ui/SKILL.md`（Apple HIG + iOS 26 Liquid Glass）

## 功能

| Tab | 内容 |
| --- | --- |
| 课表 | 周次与日期条（每日课程色点）、可展开的整月视图、下一节课提醒、当日课程时间轴（时间 / 地点 / 教师 / 类型）、**课程时间冲突红色角标**、今日概览 |
| 小工具 | 常用四宫格；学习助手 / 校园生活 / 服务大厅三组共 16 个入口 |
| 我的 | 学籍信息卡、成绩与学分统计、我的（课表/成绩/收藏/消息）、通用设置（含**作息时间**南北校区切换）、关于 |

## 启动

```bash
npm start          # 出二维码，用 Expo Go 扫码
npm run web        # 浏览器预览
npm run android    # Android 真机 / 模拟器
npm run ios        # macOS 上的 iOS 模拟器
npm run typecheck  # 类型检查
```

> Expo Go 需与项目 SDK 版本匹配（SDK 58），且**手机端与电脑端要登录同一 Expo 账号**，否则会报账号不一致。

## 教务系统同步

链路：`http://bkjw.chd.edu.cn/eams` → 302 到学校统一身份认证（CAS）
`https://ids.chd.edu.cn/authserver/login?service=...`。

App 用**学号 + 密码**在后台完成 CAS 登录（密码按学校 `encrypt.js` 的 AES-CBC 规则加密后提交），
然后**只读**抓取 5 个查询页面并解析入库：

```
/home.action                        学期名、教学周
/courseTableForStd.action           课表网格 + 课程明细
/stdExamTable.action                学期上课列表 / 考试安排
/teach/grade/course/person.action   成绩
/stdDetail.action                   学籍信息
```

> 路径白名单在 `src/services/casClient.ts` 的 `READ_ONLY_PATHS`，任何写操作（选课、退课、
> 缓考报名、学籍异动、转专业申请等）都会在请求前被拦截抛错——**不会修改你在教务系统里的任何信息**。

流程：我的 → 同步数据 → 输入学号密码 → 点「登录并同步」→ 弹窗建议保存账号 → 选「保存并登录」→ 进度条走完即更新三端。

- **保存账号**：与「通用设置 → 保存账号」同一状态；密码存 iOS 钥匙串 / Android Keystore（`expo-secure-store`）。
- **自动同步**：**默认开启**；手动再次开启时有确认弹窗（告知会保存账号密码），开启后每天 **01:00–03:00 随机时间**静默同步一次。
- **调度**：`src/services/syncScheduler.ts` 计算下一次随机时间并持久化，App 回到前台或每 60 秒检查一次到期即补跑。
  真正的后台唤醒需要 development build + `expo-background-task`，Expo Go 内只在 App 运行时生效。

接口与页面结构的实测文档见 **`docs/eams-api.md`**（端点、加密规则、表格结构、只读白名单、已知坑）。

- **作息时间**：课表只存小节号，起止时间按「我的 → 通用设置 → 作息时间」选的校区现算（北校区 / 南校区，各 11 节）。
  首次打开会按学籍里的校区猜（北校区（渭水）/ 南校区（本部）），切换后无需重新同步。作息表在 `src/services/periodTimes.ts`。
- **课程冲突**：同一天里两门不同课程的节次重叠、且周次也有交集时，两张卡片右下角会出现红色「课程冲突」角标。
  同一门课在不同教室各排一次（理论课 + 机房）不算冲突；周次不相交（如 1-9 周与 10-17 周）也不算。

- **保存账号**：开关状态与「通用设置 → 保存账号」双向一致；密码存 iOS 钥匙串 / Android Keystore（`expo-secure-store`）。
- **自动同步**：默认开启。点「登录并同步」时若未勾选保存账号，会弹窗建议保存（可选「仅这次登录」）；手动再次开启时弹出自绘确认框。开启后每天 **01:00–03:00 随机时间**同步一次。
  关掉「保存账号」会同时关掉自动同步，因为没有本机密码就无法后台登录。
- **调度方式**：`src/services/syncScheduler.ts` 计算下一次随机时间并持久化，App 回到前台或每 60 秒检查一次到期即补跑。真正的后台唤醒需要 development build + `expo-background-task`，Expo Go 内只在 App 运行时生效。
- **失败重试**：登录或同步只要报错，都会等 **2 秒自动重试一次**（CAS 验证码误报、网络抖动、残留会话都能被第二次消掉），仍失败才把错误显示到界面上。
  密码错误、学号与教务数据不一致这类型错误不重试，避免白等 2 秒。

### 数据来源清单

| 工具 | 教务系统可取 | 说明 |
| --- | --- | --- |
| 课表 | ✅ | 课程、教师、教室、周次、节次、学分 |
| 成绩查询 / GPA 计算 | ✅ | 学分、成绩、绩点（加权平均） |
| 考试安排 | ✅ | 时间、考场、座位号 |
| 校历 | ✅ | 学期名、当前教学周（来自首页文本） |
| 学籍信息 | ✅ | 学院、专业、班级、校区、学号 |
| 空教室 | ❌ | EAMS 学生端无此入口，需对接教室管理平台 |
| 图书馆座位 | ❌ | 在图书馆系统，需单独对接 |
| 校园卡 / 食堂人流 | ❌ | 一卡通与后勤平台 |
| 二手市场 / 失物招领 | ❌ | 校内社区类服务 |
| 校车时刻 / 校园网 | ❌ | 后勤与网络中心 |
| 报修 / 常用电话 / 帮助 | ❌ | 服务大厅，非教务数据 |

接口与页面结构的实测文档见 **`docs/eams-api.md`**（端点、Cookie、表格结构、抓取策略、已知坑）。

取不到数据的工具保持原来的「敬请期待」提示；已接入的工具图标右下角有绿点。

### 真实接入位置

`src/services/campusClient.ts` 内的 `loginAndFetchAll` 是唯一需要改的地方，文件头已注明典型的 EAMS 接口路径（登录 → 课表 → 成绩 → 考试 → 学籍）。测试用：密码输入 `000000` 会走「密码错误」分支。

## 液态玻璃底部栏

底部 Tab 栏在三个平台有三套实现，按可用性自动降级：

| 平台 | 实现 |
| --- | --- |
| iOS 26+ | `expo-glass-effect` 的 `GlassView`（原生 Liquid Glass） |
| iOS 15–25 | `expo-blur` 的 `BlurView`（`systemChromeMaterial`） |
| Android / Web | 半透明白底 + 0.5pt 描边 + 轻投影 |

判定逻辑在 `App.tsx`：

```ts
const canUseLiquidGlass =
  Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
```

## 目录结构

```
chutool/
├─ App.tsx                 浮动液态玻璃 Tab 栏 + 页面切换
├─ index.ts                入口
├─ app.json                Expo 配置（名称：霓裳助手 / slug：chutool）
├─ .github/skills/
│  └─ apple-minimal-tool-ui/SKILL.md    Apple 风工具类 UI 设计规范
└─ src/
   ├─ theme.ts             设计令牌（系统色、字号、间距、圆角）
   ├─ data/appData.ts      课程、工具、个人资料等示例数据
   ├─ components/
   │  ├─ Screen.tsx        大标题页头 + 滚动容器 + 圆形图标按钮
   │  └─ Group.tsx         Inset Grouped 列表（Group / Row / SwitchRow）
   └─ screens/
      ├─ TimetableScreen.tsx  课表
      ├─ ToolsScreen.tsx      小工具
      └─ ProfileScreen.tsx    我的
```

## 二次开发提示

- 换数据：改 `src/data/appData.ts`，页面不用动。
- 换主题色：改 `src/theme.ts` 里的 `colors.blue`（唯一强调色）。
- 加工具入口：在 `TOOL_SECTIONS` 里追加一项，图标用 Ionicons 名称。
- 接真实数据：课表接口建议放在 `src/services/`，用 `@react-native-async-storage/async-storage` 做本地缓存。
- 新增页面：在 `src/screens/` 建文件，并在 `App.tsx` 的 `TABS` 中登记。
