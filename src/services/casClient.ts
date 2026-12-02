import CryptoJS from 'crypto-js';
import { Platform } from 'react-native';

/**
 * 长安大学统一身份认证（CAS）账号密码登录 + EAMS 页面抓取。
 *
 * 实测（2026-10）：
 *  - 登录页 https://ids.chd.edu.cn/authserver/login?service=http%3A%2F%2Fbkjw.chd.edu.cn%2Feams%2Flogin.action
 *  - 表单字段：username / password(加密后) / passwordText(占位) / captcha /
 *             _eventId=submit / cllt=userNameLogin / dllt=generalLogin / lt / execution
 *  - 密码算法：AES-CBC，key = pwdEncryptSalt(16位)，iv = 16位随机串，
 *            明文 = 64 位随机串 + 密码，输出为 CryptoJS 默认 OpenSSL 格式 Base64
 *
 * Cookie 依赖 RN 原生 CookieJar（同域请求自动携带），无需手动维护。
 */

const CAS_BASE = 'https://ids.chd.edu.cn/authserver';
export const EAMS_BASE = 'http://bkjw.chd.edu.cn/eams';
export const EAMS_LOGIN_URL = `${EAMS_BASE}/login.action`;
export const CAS_LOGIN_URL = `${CAS_BASE}/login?service=${encodeURIComponent(
  EAMS_LOGIN_URL
)}&renew=true`;

/** 页面里出现这些标记 → 学校启用了滑动拼图人机校验，密码登录走不通 */
const CAPTCHA_PATTERN = /请完成安全验证|nc_1_wrapper|nc_iconfont|captchaVerifyParam/;

/**
 * 固定请求头：
 * - 桌面 UA + Accept: 避免 CAS 下发移动版/微信引导页（页面结构不同，取不到 execution）
 * - Accept-Language: 保持中文页面
 */
const BROWSER_HEADERS: Record<string, string> = {
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9',
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
};

const AES_CHARS = 'ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678';

const TIMEOUT_MS = 20000;

/**
 * 仅 Web 预览使用：浏览器有 CORS 限制且读不到 Set-Cookie，
 * 本地跑 `node scripts/dev-proxy.mjs` 后由它代持 Cookie 完成整条登录链。
 * 原生（iOS/Android）直连，不走代理。
 */
const WEB_PROXY = Platform.OS === 'web' ? 'http://localhost:8787' : null;

/** 带超时的 fetch，并把底层错误原文带出去，方便定位（Network request failed 等） */
async function request(url: string, init: RequestInit = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function describeError(error: unknown) {
  if (error instanceof Error) {
    if (error.name === 'AbortError') return '请求超时';
    return error.message || error.name;
  }
  return String(error);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type SimpleResponse = { status: number; url: string; text: string; hops: string[] };

/**
 * JS 侧 Cookie 罐。
 * RN 的 fetch 依赖系统 CookieJar，跨域跳转时（ids → bkjw）有可能丢 Cookie，
 * 导致 CAS 反复把人踢回登录页。这里额外自己维护一份，并作为 Cookie 头带上，
 * 两边任何一边生效都能登录成功。
 */
const cookieJar = new Map<string, string>();

function hostOf(url: string) {
  return new URL(url).host;
}

function storeCookies(url: string, response: Response) {
  const raw = response.headers.get('set-cookie');
  if (!raw) return;
  for (const part of raw.split(/,(?=\s*[^;,]+=)/)) {
    const pair = part.split(';')[0].trim();
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    cookieJar.set(`${hostOf(url)}|${pair.slice(0, eq).trim()}`, pair);
  }
}

function cookieHeaderFor(url: string) {
  const host = hostOf(url);
  const values = [...cookieJar.entries()]
    .filter(([key]) => key.startsWith(`${host}|`))
    .map(([, value]) => value);
  return values.length ? values.join('; ') : null;
}

/**
 * 解析 Location。
 * 不用 new URL(relative, base)：React Native 的 URL 实现不保证支持相对路径解析，
 * 出错时会拿到一个不相干的页面（表现为「登录页结构异常」）。
 */
function resolveLocation(location: string, base: string) {
  if (/^https?:\/\//i.test(location)) return location;

  const match = base.match(/^(https?:\/\/[^/?]+)/i);
  const origin = match?.[1] ?? '';

  if (location.startsWith('//')) {
    const protocol = base.split(':')[0];
    return `${protocol}:${location}`;
  }
  if (location.startsWith('/')) return `${origin}${location}`;
  if (location.startsWith('?')) return `${base.split('?')[0]}${location}`;

  const path = base.split('?')[0];
  const dir = path.slice(0, path.lastIndexOf('/') + 1);
  return `${dir}${location}`;
}

/** 登录页拿到后自检：没有表单就给一份可诊断的说明 */
function describeLoginPage(page: SimpleResponse) {
  const html = page.text || '';
  const flags = [
    html.includes('pwdFromId') ? '有账号表单' : '无账号表单',
    html.includes('execution') ? '有execution' : '无execution',
    /weixin|微信/i.test(html) ? '含微信登录' : '',
    /验证码|captcha/i.test(html) ? '含验证码' : '',
  ]
    .filter(Boolean)
    .join('/');

  return `登录页结构异常（HTTP ${page.status}，${html.length} 字节，${flags}，最终地址 ${page.url}）`;
}

/**
 * 手动跟随重定向。
 *
 * 为什么不用 fetch 自带的 follow：CAS 会「302 → 同一页面」反复跳（典型原因是这一跳里
 * Cookie 没被带上），RN 默认跟随会在 20 次后抛 `too many HTTP redirects`。
 * 这里每一跳都重新发起请求（credentials: include），让系统 CookieJar 有机会写入/带上，
 * 同时能看到完整跳转链，出了问题能直接报出来。
 */
async function followRedirects(
  url: string,
  init: RequestInit = {},
  maxHops = 6
): Promise<SimpleResponse> {
  let current = url;
  let method = init.method ?? 'GET';
  let body = init.body as string | undefined;
  const hops: string[] = [];

  // Web 预览：交给本地代理（它自己维护 Cookie 并跟随重定向）
  if (WEB_PROXY) {
    const proxied = `${WEB_PROXY}/?url=${encodeURIComponent(url)}`;
    const response = await request(proxied, {
      method,
      body,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
    });
    const text = await response.text();
    const finalUrl = decodeURIComponent(response.headers.get('x-proxy-final-url') ?? url);
    const hopCount = Number(response.headers.get('x-proxy-hops') ?? 0);
    return { status: response.status, url: finalUrl, text, hops: Array(hopCount).fill('hop') };
  }

  for (let hop = 0; hop <= maxHops; hop += 1) {
    const cookie = cookieHeaderFor(current);
    const response = await request(current, {
      ...init,
      method,
      body,
      redirect: 'manual',
      credentials: 'include',
      headers: {
        ...BROWSER_HEADERS,
        ...(cookie ? { Cookie: cookie } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    });

    storeCookies(current, response);
    const text = await response.text();

    // 某些平台不支持 redirect: 'manual'（RN 的 fetch 会忽略它），此时退回系统默认跟随
    if (hop === 0 && (response.status === 0 || (response.status === 200 && !text))) {
      const fallbackInit = { ...init } as RequestInit & { redirect?: RequestRedirect };
      delete fallbackInit.redirect;
      const fallback = await request(current, { ...fallbackInit, method, body });
      return { status: fallback.status, url: current, text: await fallback.text(), hops };
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return { status: response.status, url: current, text, hops };

      const next = resolveLocation(location, current);
      if (hops.includes(next)) {
        throw new Error(`统一身份认证在循环重定向（Cookie 未被接受）：${next}`);
      }
      hops.push(next);
      current = next;

      // 302/303 之后按 GET 处理
      if (response.status === 303 || (response.status <= 302 && method === 'POST')) {
        method = 'GET';
        body = undefined;
      }
      continue;
    }

    return { status: response.status, url: current, text, hops };
  }

  throw new Error(`重定向次数过多（${hops.length} 次）：${hops.slice(0, 2).join(' → ')}`);
}

/** 网络自检：分别探测认证服务器与教务系统，返回人类可读的结果 */
export async function diagnoseNetwork(): Promise<string> {
  const targets: { name: string; url: string }[] = [
    { name: '统一身份认证', url: CAS_LOGIN_URL },
    { name: '教务系统', url: `${EAMS_BASE}/home.action` },
  ];
  const lines: string[] = [];
  for (const target of targets) {
    try {
      const result = await followRedirects(target.url);
      lines.push(
        `${target.name}：HTTP ${result.status}${
          result.hops.length ? `（跳转 ${result.hops.length} 次）` : ''
        }`
      );
    } catch (error) {
      lines.push(`${target.name}：${describeError(error)}`);
    }
  }
  return lines.join('\n');
}

export class CampusAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CampusAuthError';
  }
}

function randomString(length: number) {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += AES_CHARS.charAt(Math.floor(Math.random() * AES_CHARS.length));
  }
  return result;
}

/** 与学校页面 encrypt.js 的 encryptAES 等价 */
export function encryptPassword(password: string, salt: string) {
  if (!salt) return password;
  const data = randomString(64) + password;
  const key = CryptoJS.enc.Utf8.parse(salt);
  const iv = CryptoJS.enc.Utf8.parse(randomString(16));
  return CryptoJS.AES.encrypt(data, key, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString();
}

function pick(html: string, ...patterns: RegExp[]) {
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return match[1];
  }
  return '';
}

export type CasLoginResult =
  | { ok: true }
  | {
      ok: false;
      message: string;
      /** 需要人来完成滑动验证码：密码登录这条路暂时走不通 */
      needsVerification?: boolean;
    };

/**
 * 清掉可能的旧教务/认证会话。
 * 不清理的话，换账号登录时 CAS 可能直接复用上一个人的 TGT，
 * 表现为「用 B 的密码登录，拿回来的却是 A 的课表」，或误报「需要验证码」。
 */
export async function resetSession() {
  // 1) 先让 CAS 注销（此时还需要旧 Cookie 才有效）
  try {
    await followRedirects(`${CAS_BASE}/logout`);
  } catch {
    // 没有会话时会报错，忽略即可
  }

  // 2) Web 预览：让本地代理也把 Cookie 罐清空
  if (WEB_PROXY) {
    try {
      await request(`${WEB_PROXY}/__reset`);
    } catch {
      // 代理没启动也不影响原生使用
    }
  }

  // 3) 清空 JS 侧 Cookie 罐
  cookieJar.clear();
}

/** 1. 打开登录页 → 2. 取隐藏字段 → 3. 加密密码 → 4. POST 登录 */
export async function casLogin(
  username: string,
  password: string,
  onProgress?: (message: string) => void
): Promise<CasLoginResult> {
  onProgress?.('正在准备登录环境…');
  await resetSession();

  onProgress?.('正在连接学校统一身份认证…');

  let page: SimpleResponse;
  try {
    // 移动网络偶发握手失败，首屏 GET 重试一次
    try {
      page = await followRedirects(CAS_LOGIN_URL);
    } catch {
      page = await followRedirects(CAS_LOGIN_URL);
    }
  } catch (error) {
    throw new CampusAuthError(
      `无法连接统一身份认证（${describeError(error)}）。请确认已连校园网 / 学校 VPN 后重试。`
    );
  }

  const pageHtml = page.text;

  // 学校风控：短时间多次登录失败会把 IP 冻结，这时候再重试只会越冻越久
  if (/IP冻结|已被冻结/.test(pageHtml)) {
    throw new CampusAuthError(
      '学校把当前网络的 IP 冻结了（多次无效登录触发）。请等 10 分钟再试，或改用手机流量 / 其它网络。'
    );
  }

  // 需要人机校验时页面里没有账号表单，所以必须放在 execution 检查之前
  if (CAPTCHA_PATTERN.test(pageHtml)) {
    return { ok: false, needsVerification: true, message: '学校认证服务器要求完成安全验证' };
  }

  const salt = pick(pageHtml, /id="pwdEncryptSalt"[^>]*value="([^"]*)"/);
  const execution = pick(
    pageHtml,
    /(?:id|name)="execution"[^>]*value="([^"]*)"/,
    /value="([^"]*)"[^>]*(?:id|name)="execution"/
  );
  const lt = pick(pageHtml, /(?:id|name)="lt"[^>]*value="([^"]*)"/);

  if (!execution) {
    throw new CampusAuthError(describeLoginPage(page));
  }

  onProgress?.('正在验证学号与密码…');

  const body = new URLSearchParams({
    username,
    password: encryptPassword(password, salt),
    passwordText: '',
    captcha: '',
    _eventId: 'submit',
    cllt: 'userNameLogin',
    dllt: 'generalLogin',
    lt,
    execution,
  });

  let responseText = '';
  let finalUrl = '';
  try {
    const result = await followRedirects(CAS_LOGIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: body.toString(),
    });
    responseText = result.text;
    finalUrl = result.url;
  } catch (error) {
    throw new CampusAuthError(`登录请求失败（${describeError(error)}）`);
  }

  // 仍然停在认证域 / 页面里带错误提示 → 判定失败
  const stayedOnCas = finalUrl.includes('ids.chd.edu.cn');
  const failed =
    stayedOnCas ||
    /用户名或密码错误|密码错误|账号或密码|验证码错误|账号已被锁定|用户不存在/.test(responseText);

  if (failed) {
    if (/验证码/.test(responseText)) {
      return {
        ok: false,
        needsVerification: true,
        message: '学校认证服务器要求完成安全验证',
      };
    }
    return { ok: false, message: '学号或密码错误，请检查后重试' };
  }

  return { ok: true };
}

/** 允许访问的接口：全部是**只读**的查询页，不含任何提交/修改类操作 */
export const READ_ONLY_PATHS = [
  '/home.action',
  '/home!welcome.action',
  '/courseTableForStd.action',
  '/stdExamTable.action',
  '/teach/grade/course/person.action',
  '/stdDetail.action',
  '/myPlanCompl.action',
] as const;

/**
 * 查询型端点（方法为 POST，但语义是「查」，不会改数据）。
 * 注意：`!confirmCourseTable.action`（课表确认）是写操作，**永不调用**。
 */
const QUERY_ENDPOINTS = [
  '/courseTableForStd!courseTable.action',
  '/teach/grade/course/person!search.action',
  '/teach/grade/course/person!historyCourseGrade.action',
  '/stdExamTable!examTable.action',
] as const;

export type ReadOnlyPath = (typeof READ_ONLY_PATHS)[number];

/**
 * 只读保护：任何不在白名单里的路径（例如选课、退课、缓考申请、学籍异动）
 * 都会在这里被直接拒绝，避免误改学校系统里的数据。
 */
function assertReadOnly(path: string) {
  const allowed = READ_ONLY_PATHS.some((item) => path === item);
  if (!allowed) {
    throw new Error(`[eams] 已阻止非只读访问：${path}`);
  }
}

/** 统一的只读 GET（带 Cookie 罐与重定向处理） */
async function eamsGet(path: ReadOnlyPath) {
  assertReadOnly(path);
  return followRedirects(`${EAMS_BASE}${path}`);
}

function assertQueryEndpoint(path: string) {
  if (!(QUERY_ENDPOINTS as readonly string[]).includes(path)) {
    throw new Error(`[eams] 已阻止非白名单查询接口：${path}`);
  }
}

/**
 * 课表页本身是壳，真正的数据靠表单 POST 到 !courseTable.action，
 * 且必须带页面里内嵌的 `ids`（学号内部 ID）与 semester.id。
 */
async function fetchCourseTableHtml() {
  const shell = await eamsGet('/courseTableForStd.action');
  const ids = (shell.text.match(/bg\.form\.addInput\(form,"ids","(\d+)"\)/) ?? [])[1];
  const semester = (shell.text.match(/value:"(\d+)"/) ?? [])[1] ?? '';
  if (!ids) return shell;

  const path = '/courseTableForStd!courseTable.action';
  assertQueryEndpoint(path);

  const body = new URLSearchParams({
    ignoreHead: '1',
    'setting.kind': 'std',
    startWeek: '',
    'project.id': '',
    'semester.id': semester,
    ids,
  }).toString();

  return followRedirects(`${EAMS_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
    body,
  });
}

/**
 * 成绩页里的「所有学期」视图（historyCourseGrade）。
 * 一次就把历届成绩全拿回来：本学期还没出成绩时，直接取最新一个有数据的学期。
 */
async function fetchGradesHtml() {
  const path = '/teach/grade/course/person!historyCourseGrade.action';
  assertQueryEndpoint(path);
  return followRedirects(`${EAMS_BASE}${path}?projectType=`);
}

/** 考试页是壳，真正的考试安排在 stdExamTable!examTable.action?examBatch.id=0 */
async function fetchExamsHtml() {
  const path = '/stdExamTable!examTable.action';
  assertQueryEndpoint(path);
  return followRedirects(`${EAMS_BASE}${path}?examBatch.id=0`);
}

export const EAMS_PAGE_PATHS: Record<string, ReadOnlyPath> = {
  home: '/home!welcome.action',
  courseTable: '/courseTableForStd.action',
  exams: '/stdExamTable.action',
  grades: '/teach/grade/course/person.action',
  profile: '/stdDetail.action',
  plan: '/myPlanCompl.action',
};

export type EamsPages = Partial<Record<keyof typeof EAMS_PAGE_PATHS, string>>;

/** 依次读取只读页面；任何一页失败都不影响其它页 */
export async function fetchEamsPages(
  onProgress?: (key: keyof typeof EAMS_PAGE_PATHS, message: string) => void
): Promise<EamsPages> {
  const result: EamsPages = {};

  const steps: {
    key: keyof typeof EAMS_PAGE_PATHS;
    run: () => Promise<SimpleResponse>;
  }[] = [
    { key: 'profile', run: () => eamsGet('/stdDetail.action') },
    { key: 'plan', run: () => eamsGet('/myPlanCompl.action') },
    { key: 'courseTable', run: fetchCourseTableHtml },
    { key: 'exams', run: fetchExamsHtml },
    { key: 'grades', run: fetchGradesHtml },
    { key: 'home', run: () => eamsGet('/home!welcome.action') },
  ];

  for (const step of steps) {
    onProgress?.(step.key, `正在读取${labelOf(step.key)}…`);

    // 学校服务器对连续请求比较敏感，每页之间停 1 秒，顺便避免触发风控
    await sleep(1000);

    try {
      const page = await step.run();
      if (page.status !== 200) continue;
      if (page.text.includes('authserver/login')) continue; // 会话失效
      result[step.key] = page.text;
    } catch {
      // 单页失败忽略，后续页面继续
    }
  }

  return result;
}

function labelOf(key: keyof typeof EAMS_PAGE_PATHS) {
  switch (key) {
    case 'courseTable':
      return '课表';
    case 'exams':
      return '考试安排';
    case 'grades':
      return '成绩';
    case 'profile':
      return '学籍信息';
    case 'plan':
      return '计划完成情况';
    default:
      return '首页';
  }
}
