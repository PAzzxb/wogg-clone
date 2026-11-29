# cf-worker · 采集 / 图片转发代理

一个 Cloudflare Worker，同时解决两件事：

| 问题 | 表现 | 解决 |
| --- | --- | --- |
| 站源 HTML 无 CORS 头 | 纯浏览器打开时列表一直转圈、空列表 | Worker 转发并补 `Access-Control-Allow-Origin: *` |
| 57吃瓜 图片 CDN 防盗链 | 封面/海报全部裂图（`s.chigua.media` 只放行自家域 Referer） | Worker 端按域名自动补 `Referer`（`https://57cg4.com/`） |

## 部署

**方式 A：控制台**

1. Cloudflare 控制台 → Workers & Pages → 创建 → Worker
2. 把 `image-proxy.js` 全文粘进去 → 部署
3. 记下地址，形如 `https://wogg-proxy.你的账号.workers.dev`

**方式 B：wrangler**

```bash
wrangler deploy cf-worker/image-proxy.js --name wogg-proxy
```

## 在站点里启用

打开部署好的页面 → 右下「设置」→ **采集代理地址**，填：

```
https://<你的worker子域>.workers.dev/?url=
```

保存即可。程序会自动以 `?url=<目标地址>` 调用它，HTML 抓取和图片加载都会走这个代理。

## 已内置的 Referer 映射

| 目标域名 | 补的 Referer |
| --- | --- |
| `s.chigua.media` | `https://57cg4.com/` |
| `pic.mmgbaa.cn` | `https://chigua.com/` |
| `57cg4.com` | 自身 |
| `chigua.com` / `51cg1.com` / `benefit.*` | `https://chigua.com/` |
| `xvideos.com` 系列 | `https://www.xvideos.com/` |
| `rou.video` | 自身 |

需要别的站源，改 `REFERER_RULES` 数组即可；也可以在请求里用 `&h_Referer=<编码后的地址>` 临时指定。
