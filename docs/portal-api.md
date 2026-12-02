# 信息门户（portal.chd.edu.cn）接口

学校「一网通办」门户上的数据，与教务系统（`bkjw.chd.edu.cn/eams`）是**两套会话**，
但统一由同一个 CAS（`ids.chd.edu.cn`）发身份。

## 1. 认证

门户页面全部受 CAS 保护，未登录时 302 到：

```
https://ids.chd.edu.cn/authserver/login?service=<门户页面地址>
```

- 只要 WebView 里还有 CAS 的登录票据（用户勾了「7 天免登录」），访问门户页面会**自动换票**，
  不需要再输一次账号密码；
- 没勾「7 天免登录」时票据是会话级的，关掉 App 就没了，下次要重新登录。

> ⚠️ **账号会被冻结**：短时间内从多处客户端登录，CAS 会直接拒绝并提示
> 「账号已冻结，冻结原因：账号在多处客户端登录，预计解冻时间：…」（约 3 分钟）。
> 调试时不要反复登录，一次拿到需要的东西就停。

## 2. 通知公告（`lwPsTzggApp`）

页面：`https://portal.chd.edu.cn/qljfwapp/sys/lwPsTzggApp/index.do#/ggll`
（Vue SPA，`#/ggll` 是「公告浏览」）

### 2.1 栏目（左侧部门列表）

```
POST /qljfwapp/sys/lwPsTzggApp/ggll/getLoadUserLmInfos.do
→ { code:'0', data:[ { WID, LMDM, LMMC, PX, LLQX, SFSY } ] }
```

`LMDM` 是栏目代码；全部栏目用固定值 **`ALL_LMDM`**（App 只查全部，不按部门筛）。

### 2.2 列表

```
POST /qljfwapp/sys/lwPsTzggApp/modules/ggll/cxlmxdggxx.do
Content-Type: application/x-www-form-urlencoded; charset=UTF-8
X-Requested-With: XMLHttpRequest

LMDM=ALL_LMDM&pageSize=20&pageNumber=1
```

- **分页参数是 `pageNumber`**（不是 `pageIndex` / `pageNo`），从 1 开始，`pageSize` 页面里给 10/20/50/100；
- 应带 `LMDM=ALL_LMDM`，否则可能拿不到数据。

返回：

```json
{
  "code": "0",
  "datas": {
    "cxlmxdggxx": {
      "totalSize": 31314,
      "pageNumber": 1,
      "pageSize": 20,
      "rows": [ { … } ]
    }
  }
}
```

行里的字段（实测）：

| 字段 | 含义 |
| --- | --- |
| `GGDM` | 公告代码（唯一 id，32 位十六进制） |
| `GGBT` | 公告标题 |
| `FBBM` / `LMMC` | 发布部门（两者一般相同，`FBBM` 更全） |
| `FBRXM` | 发布人姓名 |
| `FBSJ` | 发布时间，形如 `2026-10-28 18:56:19` |
| `GGLX_DISPLAY` | 公告类型显示名（如「通知」），可能为空 |
| `GGNR` | **正文 HTML**（一条几 KB，整页上百 KB） |
| `SFYD` / `YDURL` / `PCURL` | 是否已读、阅读链接（实测为空） |

### 2.3 详情

同一个接口加 `GGDM` 过滤即可取单条（已验证返回 1 条）：

```
LMDM=ALL_LMDM&pageSize=1&pageNumber=1&GGDM=5EE3EFF15EFA3974E063A2A3810A35B4
```

### 2.4 搜索（服务端模糊）

页面上的关键词框走的是同一接口的 `querySetting`（JSON 数组），条件是：

```
LMDM=ALL_LMDM&querySetting=[{"name":"GGBT","value":"建筑","builder":"include"}]&pageSize=20&pageNumber=1
→ totalSize = 101（实测）
```

**关键是 `builder` 要写 `include`（包含）**。可用的构造器在 `*searchMeta=1` 的
`builderLists.cbl_String` 里：

```json
[{"name":"equal","caption":"等于"},{"name":"notEqual","caption":"不等于"},
 {"name":"include","caption":"包含"},{"name":"notInclude","caption":"不包含"},
 {"name":"beginWith","caption":"以..开始"},{"name":"endWith","caption":"以..结束"},
 {"name":"m_value_include","caption":"多值包含"}, …]
```

踩过的坑（都不用再试了）：

- `builder: "like"` → `Not found object [like]`（`builder` 是**已注册的构造器名**，不是 SQL 操作符）；
- `builder: "cbl_String"` → `UnmodifiableRandomAccessList cannot be cast to Condition`（这是构造器**列表**的名字）；
- 只写 `{name, value}` 不写 builder → 按默认的 `equal`（精确）匹配，搜「建筑」是 0 条；
- `keyword` / `searchValue` / `quickSearch` / `GGBT_like` 这些参数都不认。

另外：**多个条件之间是 AND**（`GGBT` 和 `FBBM` 同时包含「建筑」 → 0 条），
所以 App 只按「公告标题」搜；部门 / 发布人也支持 include 单独搜
（`FBBM` 搜「图书馆」= 570 条，`FBRXM` 搜「李」= 1925 条）。

## 3. App 里的实现

| 文件 | 职责 |
| --- | --- |
| `src/services/portalApi.ts` | 列表/详情脚本 + `htmlToText`（正文 HTML → 纯文本） |
| `src/components/NoticeSheet.tsx` | 「小工具 → 学校通知」列表与详情弹层 |

- 通用任务通道：`campus.runWebTask(script, timeoutMs, url)`，第三个参数指定脚本运行在哪个站点，
  门户接口要传 `PORTAL_NOTICE_URL`（默认是教务首页）；
- **列表只回传精简字段**（id / 标题 / 部门 / 发布人 / 类型 / 时间），正文在点开某一条时按 `GGDM` 单独取，
  避免一次把上百 KB 的 HTML 塞过桥（之前登录卡死就是大字符串过桥引起的）；
- 门户和教务都只在校园网 / 学校 VPN 下可达，App 里网络错误统一提示「请连上校园网后重试」。
