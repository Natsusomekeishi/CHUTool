// 仅用于本地 Web 预览调试的转发代理（不参与打包、不影响原生）
// 作用：绕过浏览器 CORS 与「JS 读不到 Set-Cookie」的限制，由服务端持有 Cookie 完成整条登录链。
import http from 'node:http';

const PORT = 8787;
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const jar = new Map(); // host -> Map(name -> value)

function storeCookies(host, response) {
  const list = response.headers.getSetCookie?.() ?? [];
  for (const raw of list) {
    const [pair] = raw.split(';');
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!jar.has(host)) jar.set(host, new Map());
    jar.get(host).set(name, value);
  }
}

function cookieHeader(host) {
  const map = jar.get(host);
  if (!map || map.size === 0) return null;
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function followWithJar(url, method = 'GET', body, extraHeaders = {}) {
  let current = url;
  let m = method;
  let b = body;
  const hops = [];

  for (let i = 0; i < 8; i += 1) {
    const host = new URL(current).host;
    const cookie = cookieHeader(host);
    const headers = {
      'user-agent': UA,
      accept: extraHeaders.accept ?? 'text/html,application/xhtml+xml,*/*;q=0.8',
      'accept-language': 'zh-CN,zh;q=0.9',
      ...(cookie ? { cookie } : {}),
      ...(b ? { 'content-type': extraHeaders['content-type'] ?? 'application/x-www-form-urlencoded' } : {}),
    };

    const response = await fetch(current, { method: m, headers, body: b, redirect: 'manual' });
    storeCookies(host, response);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      const next = new URL(location, current).toString();
      hops.push(next);
      current = next;
      if (response.status === 303 || (response.status <= 302 && m === 'POST')) {
        m = 'GET';
        b = undefined;
      }
      continue;
    }

    return { status: response.status, url: current, text: await response.text(), hops };
  }

  throw new Error(`too many hops: ${hops.join(' -> ')}`);
}

http
  .createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Expose-Headers', 'X-Proxy-Final-Url,X-Proxy-Hops');

    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }

    const requestUrl = new URL(req.url, `http://localhost:${PORT}`);

    // 清空 Cookie 罐：换账号登录前必须清，否则会复用上一个人的 CAS 会话
    if (requestUrl.pathname === '/__reset') {
      jar.clear();
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end('jar cleared');
      console.log('RESET cookie jar');
      return;
    }

    const target = requestUrl.searchParams.get('url');
    if (!target) {
      res.writeHead(400).end('missing ?url=');
      return;
    }

    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? Buffer.concat(chunks).toString() : undefined;

    try {
      const result = await followWithJar(target, req.method, body, {
        accept: req.headers.accept,
        'content-type': req.headers['content-type'],
      });

      res.writeHead(result.status, {
        'content-type': 'text/html; charset=utf-8',
        'x-proxy-final-url': encodeURIComponent(result.url),
        'x-proxy-hops': String(result.hops.length),
      });
      res.end(result.text);
      console.log(`${req.method} ${target.slice(0, 80)} -> ${result.status} hops=${result.hops.length}`);
    } catch (error) {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(String(error?.message ?? error));
      console.log(`ERR ${target.slice(0, 80)} ${error?.message}`);
    }
  })
  .listen(PORT, () => console.log(`dev proxy listening on http://localhost:${PORT}`));
