/**
 * 玩偶聚合 · 采集与图片转发代理（Cloudflare Worker）
 * ------------------------------------------------------------------
 * 解决两个问题：
 *   1) 站源 HTML 不带 CORS 头 → 浏览器直连必被拦（表现为一直转圈/空列表）
 *   2) 57吃瓜图片 CDN（s.chigua.media）强制校验 Referer → 浏览器无法伪造，直连 403 裂图
 *
 * 部署步骤（二选一）：
 *   A. 网页版：Cloudflare 控制台 → Workers & Pages → 创建 Worker → 粘贴本文件内容 → 部署
 *   B. wrangler：wrangler deploy cf-worker/image-proxy.js --name wogg-proxy
 *
 * 部署后在站点「设置 → 采集代理地址」填入：
 *   https://<你的worker子域>.workers.dev/?url=
 * （程序会自动以 ?url=<目标地址> 的形式调用，无需改其它配置）
 *
 * 支持：
 *   - GET/POST 转发，二进制原样回传（图片可直接当 <img src> 用）
 *   - 内置常用站源的 Referer 映射（见 REFERER_RULES），也可用 h_Referer 参数强制指定
 *   - 返回全量 CORS 头，浏览器可直读
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// 目标域名 → 需要补的 Referer（按顺序匹配，命中即用）
const REFERER_RULES = [
  [/s\.chigua\.media|chigua\.media/i, 'https://57cg4.com/'],
  [/pic\.mmgbaa\.cn/i, 'https://chigua.com/'],
  [/57cg4\.com/i, 'https://57cg4.com/'],
  [/chigua\.com|51cg1\.com|benefit\.|yjnqltdr/i, 'https://chigua.com/'],
  [/xvideos/i, 'https://www.xvideos.com/'],
  [/rou\.video|rou123/i, 'https://rou.video/'],
];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Max-Age': '86400',
};

function json(body, status = 200) {
  return new Response(body, {
    status,
    headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export default {
  async fetch(request) {
    const u = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    let target = u.searchParams.get('url');
    if (!target) {
      return json('usage: https://<worker>/?url=<percent-encoded absolute URL>\n（在站点设置里填到「采集代理地址」即可）', 400);
    }
    target = decodeURIComponent(target.trim());
    if (!/^https?:\/\//i.test(target)) target = 'https://' + target;

    const headers = new Headers();
    headers.set('User-Agent', UA);
    headers.set('Accept', '*/*');
    headers.set('Accept-Language', 'zh-CN,zh;q=0.9,en;q=0.8');

    // 1) 内置 Referer 映射
    for (const [re, ref] of REFERER_RULES) {
      if (re.test(target)) {
        headers.set('Referer', ref);
        break;
      }
    }

    // 2) 调用方通过 h_<Header_Name> 参数透传自定义头（下划线转短横线）
    for (const [k, v] of u.searchParams) {
      if (!k.startsWith('h_')) continue;
      const name = k.slice(2).replace(/_/g, '-');
      if (/^(host|content-length|connection|accept-encoding)$/i.test(name)) continue;
      headers.set(name, v);
    }

    const init = { method: 'GET', headers, redirect: 'follow' };
    if (request.method === 'POST') {
      init.method = 'POST';
      init.body = await request.arrayBuffer();
      const ct = request.headers.get('Content-Type');
      if (ct) headers.set('Content-Type', ct);
    }

    let resp;
    try {
      resp = await fetch(target, init);
    } catch (e) {
      return json('proxy fetch error: ' + (e && e.message ? e.message : e), 502);
    }

    const buf = await resp.arrayBuffer();
    const out = new Headers(CORS);
    out.set('Content-Type', resp.headers.get('Content-Type') || 'application/octet-stream');
    out.set('Cache-Control', resp.ok ? 'public, max-age=3600' : 'no-store');
    const len = resp.headers.get('Content-Length');
    if (len) out.set('Content-Length', len);
    return new Response(buf, { status: resp.status, headers: out });
  },
};
