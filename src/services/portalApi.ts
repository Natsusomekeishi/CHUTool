/**
 * 信息门户「通知公告」（一网通办 qljfwapp，页面 `index.do#/ggll`）。
 *
 * 页面是 Vue SPA，数据来自 emap 框架的列表接口（已实测）：
 *   POST /qljfwapp/sys/lwPsTzggApp/modules/ggll/cxlmxdggxx.do
 *   body: LMDM=ALL_LMDM&pageSize=20&pageNumber=1      ← 分页参数叫 pageNumber
 *   body: LMDM=ALL_LMDM&pageSize=1&pageNumber=1&GGDM=<公告代码>   ← 按公告代码取单条
 * 返回：{ code, datas: { cxlmxdggxx: { totalSize, pageNumber, pageSize, rows: [...] } } }
 *
 * 几个要点：
 *  - 接口在建院门户域（portal.chd.edu.cn）下、靠门户会话鉴权，所以脚本必须跑在
 *    门户页面的上下文里（`campus.runWebTask(script, ms, PORTAL_NOTICE_URL)`）；
 *  - 只要用户用内置浏览器登录过一次统一身份认证并且勾了「7 天免登录」，
 *    CAS 的 TGT 还在 WebView 里，加载门户页会自动换票，不需要再输密码；
 *  - `GGNR`（公告正文 HTML）一条就有几 KB，整页 20 条上过百 KB，所以列表只取精简字段，
 *    正文在点开详情时按 `GGDM` 单独取。
 */

export const PORTAL_ORIGIN = 'https://portal.chd.edu.cn';
export const PORTAL_NOTICE_APP = '/qljfwapp/sys/lwPsTzggApp';
/** 隐藏 WebView 先落在这个页面，脚本才能同源请求接口 */
export const PORTAL_NOTICE_URL = `${PORTAL_ORIGIN}${PORTAL_NOTICE_APP}/index.do`;

/** 门户里「全部栏目」的代码 */
const ALL_SECTIONS = 'ALL_LMDM';

export type PortalNotice = {
  id: string;
  title: string;
  /** 发布部门 */
  dept: string;
  /** 发布人 */
  publisher: string;
  /** 公告类型（「通知」等），可能是空字符串 */
  category: string;
  /** 形如 `2026-10-28 18:56:19` */
  publishedAt: string;
};

export type NoticePage = {
  rows: PortalNotice[];
  total: number;
};

export type NoticeDetail = {
  title: string;
  dept: string;
  publisher: string;
  publishedAt: string;
  /** 正文（已从 HTML 转成纯文本） */
  content: string;
};

/** 通用小工具：同源 fetch + postMessage 回传 */
function wrapScript(body: string) {
  return `(async function () {
  var APP = ${JSON.stringify(PORTAL_NOTICE_APP)};
  function send(payload) { window.ReactNativeWebView.postMessage(JSON.stringify(payload)); }
  function post(path, body) {
    return fetch(APP + path, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: body
    }).then(function (r) { return r.text(); });
  }
  function block(text) {
    // 被重定向到统一身份认证时拿回来的是登录页
    if (!text || text.indexOf('<html') >= 0 || text.indexOf('authserver') >= 0) return null;
    var json = JSON.parse(text);
    return (json.datas && json.datas.cxlmxdggxx) || null;
  }
  try {
${body}
  } catch (error) {
    send({ __webTask: true, ok: false, error: 'network:' + String(error) });
  }
})();`;
}

/**
 * 列表：按页取公告（不含正文，回传体积小）。
 *
 * `keyword` 非空时走服务端模糊搜索：`querySetting` 里的条件构造器要用 **`include`（包含）**，
 * 不是 `like` —— 可用的构造器在 `*searchMeta=1` 返回的 `builderLists.cbl_String` 里
 * （equal / notEqual / include / notInclude / beginWith / endWith / m_value_*）。
 * 实测 `[{name:'GGBT',value:'建筑',builder:'include'}]` 能查出 101 条。
 * 多个条件之间是 AND（标题 + 部门同时包含会变成 0 条），所以这里只按标题搜。
 */
export function buildNoticeListScript(pageNo: number, pageSize = 20, keyword = '') {
  const query = keyword ? JSON.stringify([{ name: 'GGBT', value: keyword, builder: 'include' }]) : '[]';
  const form = `LMDM=${ALL_SECTIONS}&querySetting=${encodeURIComponent(query)}&pageSize=${pageSize}&pageNumber=${pageNo}`;
  return wrapScript(`
    var text = await post('/modules/ggll/cxlmxdggxx.do', ${JSON.stringify(form)});
    if (!text || text.indexOf('<html') >= 0 || text.indexOf('authserver') >= 0) {
      send({ __webTask: true, ok: false, error: 'login' });
      return;
    }
    var page;
    try {
      page = block(text);
    } catch (error) {
      send({ __webTask: true, ok: false, error: 'parse' });
      return;
    }
    if (!page) {
      send({ __webTask: true, ok: false, error: 'login' });
      return;
    }
    var rows = (page.rows || []).map(function (row) {
      return {
        id: row.GGDM || '',
        title: row.GGBT || '',
        dept: row.FBBM || row.LMMC || '',
        publisher: row.FBRXM || '',
        category: row.GGLX_DISPLAY || '',
        publishedAt: row.FBSJ || ''
      };
    });
    send({ __webTask: true, ok: true, data: JSON.stringify({ rows: rows, total: page.totalSize || rows.length }) });
  `);
}

/** 详情：按公告代码取单条（这里才需要正文） */
export function buildNoticeDetailScript(id: string) {
  const form = `LMDM=${ALL_SECTIONS}&pageSize=1&pageNumber=1&GGDM=${encodeURIComponent(id)}`;
  return wrapScript(`
    var text = await post('/modules/ggll/cxlmxdggxx.do', ${JSON.stringify(form)});
    if (!text || text.indexOf('<html') >= 0 || text.indexOf('authserver') >= 0) {
      send({ __webTask: true, ok: false, error: 'login' });
      return;
    }
    var page;
    try {
      page = block(text);
    } catch (error) {
      send({ __webTask: true, ok: false, error: 'parse' });
      return;
    }
    var row = (page && page.rows && page.rows[0]) || null;
    if (!row) {
      send({ __webTask: true, ok: false, error: 'empty' });
      return;
    }
    send({
      __webTask: true,
      ok: true,
      data: JSON.stringify({
        title: row.GGBT || '',
        dept: row.FBBM || row.LMMC || '',
        publisher: row.FBRXM || '',
        publishedAt: row.FBSJ || '',
        html: row.GGNR || ''
      })
    });
  `);
}

/**
 * HTML → 纯文本。
 *
 * 尽量保住原排版，不然通知读起来会一团糟：
 *  - 段落用 `text-indent` 做首行缩进的，补两个全角空格；
 *  - `&nbsp;` 组成的缩进原样保留；
 *  - `<br>` / `</p>` / `</div>` / `</tr>` 转成换行，`<li>` 转成「· 」，`</td>` 之间留间距；
 *  - 只压缩 3 个以上的连续换行（段落之间留一个空行）。
 */
export function htmlToText(html: string) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    // 段落首行缩进：原文用 text-indent 的，纯文本里没有对应空白，补两个全角空格
    .replace(/<(p|div)\b[^>]*text-indent[^>]*>(?!&nbsp;)/gi, '<p>\u3000\u3000')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n· ')
    .replace(/<\/td>/gi, '  ')
    .replace(/<\/(p|div|li|tr|h[1-6]|table|section)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&emsp;/gi, '\u3000')
    .replace(/&ensp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+\n/g, '\n')
    // 空段落（只剩全角/半角空白）清成真正的空行
    .replace(/^[\u3000\s]*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** 解析列表脚本回传的 JSON */
export function parseNoticePage(raw: string): NoticePage {
  try {
    const payload = JSON.parse(raw) as { rows?: PortalNotice[]; total?: number };
    const rows = (payload.rows ?? []).filter((row) => row?.title);
    return { rows, total: Number(payload.total) || rows.length };
  } catch {
    return { rows: [], total: 0 };
  }
}

/** 解析详情脚本回传的 JSON */
export function parseNoticeDetail(raw: string): NoticeDetail {
  const payload = JSON.parse(raw) as {
    title?: string;
    dept?: string;
    publisher?: string;
    publishedAt?: string;
    html?: string;
  };
  return {
    title: payload.title ?? '',
    dept: payload.dept ?? '',
    publisher: payload.publisher ?? '',
    publishedAt: payload.publishedAt ?? '',
    content: htmlToText(payload.html ?? ''),
  };
}
