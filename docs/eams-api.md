# 长安大学教务系统（EAMS）接口与数据结构

> 本文是**2026-10-28 实测**（登录后逐页抓真实 DOM）整理的结果，用于 CHUTool 的同步模块。
> 文档只记录端点与数据结构，**不包含任何账号、密码或个人成绩数据**。

## 1. 认证链路

```
GET  http://bkjw.chd.edu.cn/eams
  302 → https://ids.chd.edu.cn/authserver/login?service=http%3A%2F%2Fbkjw.chd.edu.cn%2Feams%2Fhome.action
POST 统一身份认证（账号登录 tab：学号/工号 + 密码 + 可选「7天免登录」）
  302 → http://bkjw.chd.edu.cn/eams/home.action;jsessionid=XXXX
```

要点：

- 认证是 **Apereo CAS**（统一身份认证 `ids.chd.edu.cn`），登录页还有「验证码登录」「微信扫码」两种方式。
- 登录成功后 EAMS 使用 `jsessionid` 会话，**所有后续请求必须复用同一 Cookie**。
- 登录页的表单提交走页面 JS（`javascript:void(0)` 绑定的 click），不是普通 form submit；
  所以**不要在 App 里自己拼 POST**，用 WebView 走官方页面最稳。

### 换账号时必须先清会话

CAS 会记住浏览器里的 TGT。不清掉就直接登录另一个账号，可能出现两种异常：

1. 拿回来的仍是**上一个人**的课表（表现为「用 B 的密码登录，显示 A 的名字」）；
2. 认证服务器把「上一个人」的失败尝试算到你头上，直接要求输入**验证码**。

因此 `casLogin` 在取登录页之前会先跑 `resetSession()`：

```
GET  https://ids.chd.edu.cn/authserver/logout   // 注销服务端会话
GET  http://localhost:8787/__reset              // 仅 Web 预览：清掉本地代理的 Cookie 罐
cookieJar.clear()                              // 清掉 JS 侧的 Cookie 罐
```

另外同步完成后会用学籍页的 `学号` 与登录学号比对，不一致直接报错，而不是把别人的数据写进本地缓存。
登录表单也不再提交 `rememberMe`（CAS 的「7 天免登录」会让旧会话长期存活，换账号时更容易串号）。

### 风控：滑动验证码与 IP 冻结

短时间反复登录会触发学校风控，实测两级：

1. **滑动拼图**「请完成安全验证」（页面没有账号表单，也没有 `execution`，所以解析会以为「登录页结构异常」）；
2. **IP 冻结**——继续尝试就直接把整个出口 IP 停掉，返回 `IP冻结提示` 内嵌页：

```
抱歉，您的IP（x.x.x.x）已被冻结
可能是由于多次无效登录尝试或其他异常活动导致。请稍后再试，或联系管理员处理。
```

> ⚠️ 这两种情况下**重试只会让情况更糟**。`casLogin` 现在会先识别 `IP冻结|已被冻结` 直接给出提示并禁止重试，
> 再识别验证码标记（`请完成安全验证 / nc_1_wrapper / nc_iconfont / captchaVerifyParam`）走人工验证流程。
> `shouldRetry()` 里也把 `安全验证 | 冻结` 排除掉了。

正确做法不是去自动解验证码，而是**降低登录频率 + 人工过一次**：

- 内置 WebView（`src/components/WebLoginSheet.tsx`）打开官方登录页，**用户自己滑一次**；
- 登录成功后由页面内注入的脚本用 `fetch(..., {credentials:'include'})` 抓那 6 个只读页
  （同源请求自动带 Cookie，不需要读取 HttpOnly Cookie），HTML 交回 App 复用 `parseEamsPages()`；
- 之后应尽量复用这次会话，避免再次触发风控。

### 现在的登录方式：内置浏览器 + 复用会话（v0.0.1 起）

App 里**不再有账号密码输入框**，也不再自己拼 CAS 的 POST：

1. 点「同步数据」→ 未登录则直接弹出 `WebLoginSheet`（`react-native-webview` 打开
   `https://ids.chd.edu.cn/authserver/login`），顶部提示「用学号 + 密码登录，建议勾选「7 天免登录」」；
2. 登录成功后页面内注入脚本（`src/services/webviewSync.ts` 的 `buildSyncScript()`）用
   同源 `fetch(..., {credentials:'include'})` 抓 6 个只读页，HTML 交回 App 解析；
3. 抓完弹一次「保存登录信息到本地？」，同意则写入 `remember` + 默认开启每日自动同步；
4. 之后所有同步（点「同步数据」后的「同步」/ 上午、下午首次打开 App）都由**隐藏的 `SessionSync` WebView**执行
   （`buildSessionScript()`），直接复用 WebView 原生 Cookie 库里的会话，不再走登录；
5. 会话过期时脚本回报 `not-logged-in`（表现为被重定向离开 `bkjw.chd.edu.cn`）：
   **手动同步**直接弹回登录页，**自动同步**在「我的 - 同步数据」行写「自动同步失败，请重新登录」并推一条本地通知。

> 「7 天免登录」的 Cookie 是唯一能让会话跨 App 重启存活的东西——学校的 `JSESSIONID` 是会话级
> Cookie，进程结束就没了。勾上它，自动同步才不会反复要求重新登录。
>
> 自动同步不在凌晨定时跑：真正的后台唤醒（expo-background-task）无法驱动 WebView 带 Cookie 抓页，
> 所以改成「**上午 / 下午首次打开 App 时各同步一次**」——`halfDaySlot()` 把一天分成
> `YYYY-M-D-AM` / `YYYY-M-D-PM`，上次同步不在当前这个半天就会补一次。

### 退出 / 清理缓存：真的把 WebView 的登录状态删掉

只清本地 AsyncStorage 是不够的：Cookie 还留在 WebView 的原生 Cookie 库里，下次打开登录页会直接是已登录。
所以在 `campus.logout()` 里会先调 `clearWebViewCookies()`（`src/services/cookieStore.ts`）：

```ts
await CookieManager.clearAllStores(); // iOS：NSHTTPCookieStorage + WKHTTPCookieStore；Android：共享 WebView 存储
```

用的库是 `@preeternal/react-native-cookie-manager`（新架构 TurboModule，旧的
`@react-native-cookies/cookies` 已废弃）。Web 端由 `cookieStore.web.ts` 顶掉，不打包原生实现。
清完后 `sessionEpoch` 会 +1，用作 `WebLoginSheet` 的 `key`，强制重建 WebView 回到登录页。

## 2. 页面清单（均在 `http://bkjw.chd.edu.cn/eams` 下）

| 功能 | 地址 | 说明 |
| --- | --- | --- |
| 首页 | `/home.action` | 显示「本周为 2026-2027 学年第 1 学期的第 9 教学周」等 |
| 学籍信息 | `/stdDetail.action` | 标签页：学籍信息 / 资料申请修改 / 学生基本信息 / 考生信息 / 联系信息 |
| 我的课表 | `/courseTableForStd.action` → `/courseTableForStd!courseTable.action` | 含课表网格 + 课程明细表 |
| 我的考试 | `/stdExamTable.action` → `/stdExamTable!examTable.action?examBatch.id=0` | 外壳 + 真正的考试安排片段 |
| 我的成绩 | `/teach/grade/course/person.action` → `person!historyCourseGrade.action?projectType=` | **所有学期**成绩（含学期汇总表） |
| 选课 | `/stdElectCourse.action` | 未接入 |
| 培养方案 | `/myPlan.action` | 培养计划课程列表（不含 GPA） |
| 计划完成情况 | `/myPlanCompl.action` | **官方 GPA / 要求学分 / 实修学分**，已接入 |
| 空闲教室查询 | `/classroom/apply/free.action` → `/classroom/apply/free!search.action` | 表单 + 查询（POST），已接入 |
| 全校开课查询 | `/stdSyllabus.action` | 只用来给 session「预热 project」 |

- `projectType`：空字符串为「主修」，`1` 为辅修。实测两者对本账号返回相同内容。
- `semesterId`：单学期成绩接口 `person!search.action?semesterId=262` 的参数；实测 261/260 等值都返回空，**不靠它回退学期**。
- **学期回退只适用于成绩**：成绩改用 `person!historyCourseGrade.action`，一次拿回历届成绩，
  本地只展示「最近一个有成绩的学期」——例如现在是 2026-2027 第 1 学期且成绩未发布，
  就只显示 2025-2026 **第 2 学期**，不会把上一学年的两个学期都铺出来。
  **一次请求即可**（`historyCourseGrade` 本身就返回全部学期），不需要抓两次。
- **考试不回退学期**：考试只展示当前学期的排考，当前学期没有就是「暂无考试安排」，
  不会拿上个学期的考试来充数（因此空结果也当作有效结果写入缓存，见 `parseEamsPages`）。
- **课表 / 考试无法回退学期**：`courseTableForStd!courseTable.action` 会忽略 `semester.id`（传 259/260/261/262 返回完全一致），
  切学期的 `dataQuery!changeProjectId.action` 实测 500。两者只能取「当前学期」。
- **GPA 来源**：`/myPlanCompl.action` 页头一行就是官方口径：
  `要求学分/实修学分: 173 / 87  GPA: 3.5`。App 优先用它，拿不到时才退回本地按成绩加权计算。
  （注意：`/planCompl.action`、`/teach/plan/planCompl.action` 返回 403，`/myPlan!compl.action` 返回 500，都不可用。）

## 3. 数据结构

### 3.1 课表网格 `#manualArrangeCourseTable`（class `gridtable`）

行 0 是表头：

```
["节次/周次", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"]
```

其后每行是一个**小节**（1…11，实测量到 11 行数据），首列是 `<font>1</font>` 形式的节次号。

单元格内容为多行文本（`<br>` 分隔），格式：

```
课程名称(课程代码) (教师1,教师2)
(周次描述,*教室)
实践周：[11, 14, 19, 20]
```

例如（结构示意，非真实课程）：

```
课程A(41ZY1209.01) (张老师)
(1-10 12-13,*WM1116☆)
```

解析规则：

1. 用 `/^(.*?)\(([0-9A-Za-z.]+)\)\s*\((.*)\)$/` 匹配「课程名 + 代码 + 教师」行；
2. 用 `/^\(([^,]*),\s*\*?([^)]*)\)$/` 匹配紧随其后的「周次 + 教室」行，`☆/*` 是标记符号需去掉；
3. 一门课跨多个小节时，会在连续多行的同一列重复出现 → 按 `课程名 + 星期 + 教室` 合并，取最小/最大节次映射成起止时间；
4. 「实践周：[…]」是额外信息，可忽略或作为备注。

#### 小节 → 时间对照表（长安大学教学时间安排表）

节次号本身不含时间，需要本地映射；**北校区与南校区作息不同**，用户在「我的 → 通用设置 → 作息时间」里切换。
课表只存小节号（`startPeriod` / `endPeriod`），起止时间在渲染时按当前校区换算，所以切换校区不用重新同步。

| 节次 | 北校区（渭水） | 南校区（本部） |
| --- | --- | --- |
| 1 | 08:30–09:15 | 08:00–08:45 |
| 2 | 09:20–10:05 | 08:55–09:40 |
| 3 | 10:25–11:10 | 10:10–10:55 |
| 4 | 11:15–12:00 | 11:05–11:50 |
| 5 | 14:00–14:45 | 14:00–14:45 |
| 6 | 14:50–15:35 | 14:55–15:40 |
| 7 | 15:55–16:40 | 16:00–16:45 |
| 8 | 16:45–17:30 | 16:55–17:40 |
| 9 | 19:00–19:45 | 19:00–19:45 |
| 10 | 19:50–20:35 | 19:55–20:40 |
| 11 | 20:40–21:25 | 20:50–21:35 |

作息表在 `src/services/periodTimes.ts`，作息调整时只改这一处。
第 11 节是晚课加排（学校公布的表只到第 10 节，`unitCount` 实测为 11），按前序节奏顺延；
超出 11 节的数据同样按「45 分钟课时 + 5 分钟课间」继续顺推，不会算成第 1 节。

### 3.2 课程明细表 `table[id^="grid"]`（第一个 gridtable）

表头：

```
序号 | 课程序号 | 课程代码 | 课程名称 | 课程类别 | 学分 | 修读类别 | 修读类别细分 | 起始周 | 教师 | 备注 | 操作
```

用途：补全课表的「学分 / 课程类别 / 起始周」，按 `课程名称` 关联即可。

### 3.3 成绩表（`/teach/grade/course/person.action`）

页面出现两张 `table.gridtable`（主修 / 辅修），静态表头：

```
学年学期 | 课程代码 | 课程序号 | 课程名称 | 课程类别 | 学分
```

> 有成绩数据时表格由页面脚本补出「成绩 / 绩点」等列；这些列**由 JS 动态添加**，
> 因此必须等页面渲染完成后读 DOM，直接 `fetch` 原始 HTML 大概率只有表头。

### 3.4 考试页（`/stdExamTable.action`）

1. 「学期上课列表」表：

```
课程序号 | 课程名称 | 课程类别 | 开课院系 | 学分
```

2. 考试安排表（`/stdExamTable!examTable.action?examBatch.id=0`，实测表头固定 9 列）：

```
课程序号 | 课程名称 | 考试类别 | 考试日期 | 考试安排 | 考试地点 | 考场 座位号 | 考试情况 | 其它说明
```

**坑（曾经导致「明明有考试却显示 0 场」）**：
- 时间列叫「**考试安排**」而不是「考试时间」，按「考试时间 / 时间」匹配会漏掉整张表。
- 考场与座位在**同一列表头**「考场 座位号」里。
- 未排考的格子写的是「时间未安排 / 地点未安排」（有时中间还夹空格 `地点未安 排`），
  解析时要把这类占位文字识别成「未排考」，不能当成真实时间地点。
- 「考试批次」下拉：`0`=全部（默认，`bg.Go('/eams/stdExamTable!examTable.action?examBatch.id=0')`），
  另有 `1404`=期中考试、`1403`=期末考试(学院)；直接请求这两个 id 会返回「请不要过快点击」，
  所以**只请求 `examBatch.id=0`**。

### 3.5 学籍信息（`/stdDetail.action`）

表格式「标签：值」成对出现，可用规律解析：**单元格文本以全角冒号 `：` 结尾即为标签，下一个单元格是值**。

实测字段：

```
学号 / 姓名 / 英文名 / 性别 / 所在年级 / 学制 / 项目 / 学历层次 / 学生类别 / 院系 /
专业 / 方向 / 入学日期 / 预毕业时间 / 行政管理院系 / 学习形式 / 是否在籍 / 是否在校 /
所属校区 / 行政班级 / 学籍生效日期 / 是否有学籍 / 培养方案 / 学生分类 / 备注
```

下方还有「学籍历史」表：

```
开始时间 | 结束时间 | 年级 | 管理院系 | 专业 | 方向 | 是否在校 | 行政班 | 学籍状态 | 备注
```

### 3.6 空闲教室（`/classroom/apply/free.action`）

「公共服务 → 空闲教室查询」。表单页三个 `<select>`：`classroom.campus.id`（2 = 北校区/渭水，3 = 南校区北院）、
`classroom.building.id`（教学楼，`0` = 全部）、`classroom.type.id`（教室类型）。查询是 POST：

```
POST /eams/classroom/apply/free!search.action
Content-Type: application/x-www-form-urlencoded

classroom.type.id=&classroom.campus.id=2&classroom.building.id=&seats=&classroom.name=
&cycleTime.cycleCount=1&cycleTime.cycleType=2&cycleTime.cycle=1
&cycleTime.weekday=4&cycleTime.startWeek=9&cycleTime.endWeek=9
&cycleTime.dateBegin=2026-10-29&cycleTime.dateEnd=2026-10-29
&roomApplyTimeType=0&timeBegin=1&timeEnd=4
```

**四个必须知道的坑**（都踩过）：

1. **`project not selected`（500）**：session 里没有「项目」，直接打开 `free.action` 或 `free!search.action` 就 500。
   网页上表现为「点一下旁边的菜单再点回来就好了」—— 因为别的页面把 project 写进了 session。
   所以先用 `GET /eams/stdSyllabus.action` 预热一次；App 里 `classroomApi.ts` 在拿不到表单/结果时会自动预热并重试一次。
2. **只能按「周」查**：天模式（`cycleType=3` 之类）会 NPE（`FreeAction.buildApplyTimeByWeekState`）。
   固定用 `cycleType=2` + `cycle=1`（连续周）+ `startWeek=endWeek=当前周` + `weekday`（1=周一 … 7=周日）。
3. **限流**：连续点会返回「请不要过快点点击」，也就是用户看到的「错误请重试」。App 里两次请求至少间隔 1.2s，
   查询按钮在请求期间禁用；脚本会把这段文案识别成 `rate` 错误，界面提示「等几秒再试」。
4. **`free!getBuildingsByCampus.action` 是坏的**（服务端 `NoSuchMethodException`，页面 JS 调它必 500），
   所以「校区 → 教学楼」的联动拿不到，教学楼列表只能从 `free.action` 的 `<select>` 里解析全部楼栋。

结果表每页 20 条，翻页参数是 `pageNo`（1 起）；总条数在页面脚本 `pageInfo(1,20,总数)` 里
（实测北校区周四 1-4 节共 **750** 间）。表格 6 列：

```
序号 | 教室名称 | 教学楼 | 校区 | 教室设备配置 | 容量
```

**容量档位**：`seats` 只能表达「容量下限」（>=），所以 App 的「小/中/大教室」是这样映射的：

| 档位 | 传给接口的 `seats` | 本地再过滤 |
| --- | --- | --- |
| 不限 | 空 | 不过滤 |
| 小教室（60 人及以下） | 空 | `容量 <= 60` |
| 中教室（61–119 人） | `61` | `61 <= 容量 <= 119` |
| 大教室（120 人以上） | `120` | `容量 >= 120` |

## 4. 抓取策略（App 内实现）

### 4.1 登录（唯一会写入的请求，仅限认证）

```
GET  CAS 登录页 → 解析隐藏字段 execution / lt / pwdEncryptSalt
POST 同一 URL（application/x-www-form-urlencoded）
     username / password(加密) / passwordText(空) / captcha(空)
     _eventId=submit / cllt=userNameLogin / dllt=generalLogin / lt / execution / rememberMe=true
```

密码加密（与网页 `encrypt.js` 等价）：

```
key = pwdEncryptSalt(16 位)          iv = 16 位随机串
plaintext = 64 位随机串 + 密码
AES-CBC / Pkcs7 → CryptoJS 默认 OpenSSL 格式 Base64
随机字符集：ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678
```

### 4.2 数据抓取（全部只读）

登录成功后直接用带 Cookie 的 `fetch` 依次 GET：

| 路径 | 是否服务端渲染 | 备注 |
| --- | --- | --- |
| `/home.action` | ✅ | 学期名、教学周 |
| `/courseTableForStd.action` | ✅ | 含 `#manualArrangeCourseTable` 网格 |
| `/stdExamTable.action` | ✅（部分） | 学期上课列表；考试安排由 JS 填充 |
| `/teach/grade/course/person.action` | ❌ | 页面是骨架，需 `person!search.action?semesterId=…` 片段 |
| `/stdDetail.action` | ✅ | 「标签：值」成对表格 |

实测注意点：

- 直接用 `fetch` 请求 `courseTableForStd!courseTable.action` 会返回 **500**（需要页面上下文/参数）；
  App 改为请求 `courseTableForStd.action` 再取 HTML 里的表格。
- 成绩数据来自 `person!search.action?semesterId=262&projectType=` 返回的 HTML 片段，
  需要带 `X-Requested-With: XMLHttpRequest`；当前学期未出成绩时表格为空。
- Cookie 依赖 RN 原生 CookieJar（iOS `NSHTTPCookieStorage` / Android `CookieJar`），
  同域请求会自动携带，不要手动拼 `Cookie` 头。

对应代码：

| 文件 | 职责 |
| --- | --- |
| `src/services/casClient.ts` | CAS 登录（AES 加密，现仅作脚本/回退用）+ 只读白名单 + 逐页抓取 |
| `src/services/webviewSync.ts` | 注入 WebView 的抓取脚本（登录后抓页 / 复用会话抓页） |
| `src/components/WebLoginSheet.tsx` | 内置浏览器登录页 |
| `src/components/SessionSync.tsx` | 隐藏 WebView，复用 Cookie 做同步 |
| `src/services/cookieStore.ts` | 清 WebView 的 Cookie（新架构 TurboModule） |
| `src/services/eamsHtml.ts` | HTML → 课表/成绩/考试/学籍 结构（按表头文字匹配列） |
| `src/services/classroomApi.ts` | 空闲教室：查询脚本 + 下拉/结果解析 |
| `src/components/ClassroomSheet.tsx` | 「小工具 → 空教室」界面 |

### 4.4 页面级贴查询：WebView 任务通道

有些数据不是「打开就有一张静态表」（如空闲教室要 POST 表单、可能被限流），
在一个已登录的 WebView 里用同源 `fetch` 跑脚本比在 RN 里模拟要稳。
用法：

```ts
const result = await campus.runWebTask(buildFreeRoomScript(query), 25000);
// result = { ok, data, error }，error 为脚本自报的 'rate' | 'project' | 'login' | 'timeout' | 'web' …
```

- 任务排队到隐藏的 `SessionSync` WebView 上执行（一次只能一个任务），脚本自己 `postMessage({ __webTask: true, ok, data, error })` 回来；
- 网页预览（`Platform.OS === 'web'`）会直接返回 `error: 'web'`，界面提示「请在手机上使用」。
| `src/services/eamsNormalize.ts` | 节次→时间、学分→标签等归一化 |
| `src/state/CampusContext.tsx` | 登录、进度、缓存、自动同步 |

### 4.3 只读约束（硬限制）

`casClient.ts` 里维护 `READ_ONLY_PATHS` 白名单，任何不在名单内的路径会被直接抛错拦截：

```
/home.action
/courseTableForStd.action
/stdExamTable.action
/teach/grade/course/person.action
/stdDetail.action
```

因此选课、退课、缓考/补考报名、学籍异动、转专业申请等**写操作不会被调用**。
新增接口时必须先确认是查询页再入白名单。

## 5. 能取到 / 取不到

| 数据 | 来源 | 状态 |
| --- | --- | --- |
| 课表（课程/教师/教室/周次/节次） | `courseTableForStd` | ✅ |
| 课程明细（学分/类别） | 课表页 grid 表 | ✅ |
| 成绩、绩点 | `teach/grade/course/person` | ✅（需等待 JS 渲染） |
| 考试安排（时间/考场/座位） | `stdExamTable` | ✅（未发布时为空） |
| 学籍信息 | `stdDetail` | ✅ |
| 当前教学周、学期 | `home.action` 文本 | ✅ |
| 空教室 | —— | ❌ EAMS 学生端无此入口，需另找教务处/教室管理平台 |
| 图书馆座位、校园卡、食堂、二手、校车、校园网、报修 | —— | ❌ 不在教务系统内 |

## 6. 安全与合规约定

- **只读**：仅访问白名单内的 6 个查询页，任何写操作（选课/退课/申请/修改）都不调用；
- **不存密码**：App 内没有账号密码输入框，密码只在学校自己的登录页里输入，
  App 只保留 WebView 自带的会话 Cookie（系统 Cookie 库，不导出、不写进业务存储）；
  仓库与日志中不得出现账号密码；
- 同步结果缓存在本机（AsyncStorage），不上传任何服务器。

> 注意：教务系统属于学校信息系统，自动化访问请控制频率（默认上午、下午首次打开 App 各同步一次），
> 不要高频轮询，避免给学校服务器造成压力或触发风控。
