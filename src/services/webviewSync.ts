/**
 * 「人工过一次验证码」的同步方案。
 *
 * 学校在短时间多次登录后会弹出滑动拼图（「请完成安全验证」），密码登录走不通。
 * 这里的做法不是绕过它，而是：
 *   1. 用内置 WebView 打开学校登录页，**用户自己滑一次**；
 *   2. 登录成功后 WebView 已经带着有效的会话 Cookie，于是让**页面自己**去抓那几页只读数据
 *      （同源 fetch，Cookie 自动带上，不需要读取 HttpOnly Cookie）；
 *   3. 把 HTML 交回 App，复用已有的 `parseEamsPages()` 解析。
 *
 * 人机校验始终是人做的，App 只负责复用这次会话。
 */
import { EAMS_BASE } from './casClient';

/** 登录成功后落在任意 bkjw 的 /eams/ 页面都算成功 */
export function isInsideEams(url: string) {
  return /bkjw\.chd\.edu\.cn\/eams\//i.test(url);
}

/** 需要抓取的只读页面，与 `fetchEamsPages` 一一对应 */
export type VerifiedPages = Partial<
  Record<'profile' | 'plan' | 'courseTable' | 'exams' | 'grades' | 'home', string>
>;

/** 要抓几页（用于展示「读取中 3/6」与判断是否收齐） */
export const SYNC_PAGE_COUNT = 6;

/**
 * WebView 回传的消息。
 *
 * 页面 HTML 体积很大（一堆页面加起来可能上光字节），一次性 `postMessage` 会导致
 * 序列化 + 跳原生桥阻塞 UI（表现就是「登录成功后 App 卡死几秒到十几秒」），
 * 所以每页单独发一条 `chunk`，最后发一条 `done`。
 */
export type SyncMessage =
  | { ok: true; chunk: { key: keyof VerifiedPages; html: string } }
  | { ok: true; done: true }
  | { ok: true; pages: VerifiedPages }
  | { ok: false; error?: string };

export type SyncProgress =
  | { status: 'pending'; count: number }
  | { status: 'done'; pages: VerifiedPages }
  | { status: 'error'; error: string };

/** 把逐条回传的消息累加成完整页面集；完成时返回 `done` */
export function createPageCollector() {
  const pages: VerifiedPages = {};

  return {
    reset() {
      for (const key of Object.keys(pages) as (keyof VerifiedPages)[]) delete pages[key];
    },
    push(raw: string): SyncProgress {
      let message: SyncMessage;
      try {
        message = JSON.parse(raw) as SyncMessage;
      } catch {
        return { status: 'error', error: 'parse' };
      }
      if (!message || typeof message !== 'object') return { status: 'error', error: 'parse' };
      if (message.ok === false) return { status: 'error', error: message.error || 'unknown' };
      if ('done' in message) return { status: 'done', pages };
      if ('chunk' in message) {
        pages[message.chunk.key] = message.chunk.html;
        return { status: 'pending', count: Object.keys(pages).length };
      }
      if ('pages' in message) {
        Object.assign(pages, message.pages);
        return { status: 'done', pages };
      }
      return { status: 'error', error: 'unknown' };
    },
  };
}

const FETCH_BODY = `(function () {
  var BASE = ${JSON.stringify(EAMS_BASE)};
  function get(url) {
    return fetch(url, { credentials: 'include' }).then(function (r) { return r.text(); });
  }
  function post(url, body) {
    return fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: body
    }).then(function (r) { return r.text(); });
  }
  function send(payload) {
    window.ReactNativeWebView.postMessage(JSON.stringify(payload));
  }
  // 每页单独发一条，避免一次性传几 MB 卡住 UI
  function save(key, html) {
    send({ ok: true, chunk: { key: key, html: html } });
  }
  (async function () {
    try {
      save('profile', await get(BASE + '/stdDetail.action'));
      save('plan', await get(BASE + '/myPlanCompl.action'));

      // 课表是壳，真数据要 POST，且必须带页面内嵌的 ids 与 semester.id
      var shell = await get(BASE + '/courseTableForStd.action');
      var ids = /bg\\.form\\.addInput\\(form,"ids","(\\d+)"\\)/.exec(shell);
      var semester = /value:"(\\d+)"/.exec(shell);
      if (ids) {
        var body =
          'ignoreHead=1&setting.kind=std&startWeek=&project.id=&semester.id=' +
          (semester ? semester[1] : '') +
          '&ids=' +
          ids[1];
        save('courseTable', await post(BASE + '/courseTableForStd!courseTable.action', body));
      } else {
        save('courseTable', shell);
      }

      save('exams', await get(BASE + '/stdExamTable!examTable.action?examBatch.id=0'));
      save('grades', await get(
        BASE + '/teach/grade/course/person!historyCourseGrade.action?projectType='
      ));
      save('home', await get(BASE + '/home!welcome.action'));

      send({ ok: true, done: true });
    } catch (error) {
      send({ ok: false, error: String(error) });
    }
  })();
})();
true;`;

/**
 * 注入到「登录用」WebView 的脚本：
 * 只在已经进入教务系统时才抓数据（还在登录页就什么都不做），避免用户刚打开就报错。
 */
export function buildSyncScript() {
  return `if (location.href.indexOf('bkjw.chd.edu.cn') >= 0) { ${FETCH_BODY} }`;
}

/** 用户点「已登录 / 重新读取」时注入：不管当前在哪，直接抓一遍 */
export function buildFetchScript() {
  return FETCH_BODY;
}

/**
 * 注入到「会话复用」隐藏 WebView 的脚本：
 * 每次都执行。如果被踢回登录页（会话过期），回报 `not-logged-in`，
 * 由上层决定是弹登录页（手动）还是失败提示 + 通知（自动）。
 */
export function buildSessionScript() {
  return `(function () {
    if (location.href.indexOf('bkjw.chd.edu.cn') < 0) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ ok: false, error: 'not-logged-in' }));
      return;
    }
    ${FETCH_BODY}
  })();`;
}
