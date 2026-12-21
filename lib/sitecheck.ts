import type { SiteAudit, SiteAuditCheck } from "./types";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function get(url: string, timeoutMs = 12000): Promise<{ ok: boolean; status: number; text: string; finalUrl: string; lastModified?: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" },
      redirect: "follow",
      signal: ctrl.signal,
      cache: "no-store",
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      text,
      finalUrl: res.url || url,
      lastModified: res.headers.get("last-modified") ?? undefined,
    };
  } catch (e) {
    return { ok: false, status: 0, text: "", finalUrl: url };
  } finally {
    clearTimeout(timer);
  }
}

function parseMeta(html: string): { title: string; description: string; hasViewport: boolean; jsonLd: number } {
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? "").trim();
  let description = "";
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = (tag.match(/\bname\s*=\s*["']([^"']+)["']/i) ?? [])[1]?.toLowerCase() ?? "";
    if (name === "description" || !description && name === "og:description") {
      const content = (tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i) ?? [])[1] ?? "";
      if (content) description = decode(content).trim();
      if (name === "description") break;
    }
  }
  const hasViewport = /<meta\b[^>]*name\s*=\s*["']viewport["']/i.test(html);
  const jsonLd = (html.match(/application\/ld\+json/gi) ?? []).length;
  return { title, description, hasViewport, jsonLd };
}

function decode(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
}

function textOf(html: string): string {
  return decode(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function countGroup(checks: SiteAuditCheck[], g: SiteAuditCheck["group"]) {
  const arr = checks.filter((c) => c.group === g);
  return { pass: arr.filter((c) => c.pass).length, total: arr.length };
}

/** 对品牌官网做一次轻量诊断（首页 + robots.txt + sitemap.xml） */
export async function runSiteAudit(site: string): Promise<SiteAudit> {
  const host = (site || "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const checkedAt = new Date().toISOString();
  if (!host) {
    return {
      url: "",
      checkedAt,
      ok: false,
      error: "未配置官网域名",
      checks: [],
      groups: { F1: { pass: 0, total: 6 }, F2: { pass: 0, total: 5 }, F4: { pass: 0, total: 5 } },
    };
  }
  const url = `https://${host}/`;
  const [home, robots, sitemap] = await Promise.all([
    get(url),
    get(`https://${host}/robots.txt`, 8000),
    get(`https://${host}/sitemap.xml`, 8000),
  ]);

  if (!home.ok) {
    return {
      url,
      checkedAt,
      ok: false,
      status: home.status || undefined,
      error: home.status ? `首页返回 HTTP ${home.status}` : "首页无法访问（网络超时或域名不可达）",
      checks: [],
      groups: { F1: { pass: 0, total: 6 }, F2: { pass: 0, total: 5 }, F4: { pass: 0, total: 5 } },
    };
  }

  const html = home.text;
  const meta = parseMeta(html);
  const text = textOf(html);
  const links = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  const lowerHtml = html.toLowerCase();

  const hasLink = (re: RegExp) => links.some((l) => re.test(l)) || [...html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].some((m) => re.test(textOf(m[1])));
  const hasProducts = hasLink(/products?|product|cpzx|chanpin/i) || /产品中心|产品展示|全部产品/.test(text);
  const hasAbout = hasLink(/about|gywm|jianjie/i) || /关于我们|公司简介|企业简介/.test(text);
  const hasContact = /tel:\s*\+?\d|1[3-9]\d{9}|0\d{2,3}[-\s]?\d{7,8}|[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(html) || /联系我们|联系地址|服务热线|售后电话/.test(text);
  const isHttps = home.finalUrl.startsWith("https://");

  const social: string[] = [];
  const socialHosts: [RegExp, string][] = [
    [/weibo\.com/i, "微博"],
    [/douyin\.com/i, "抖音"],
    [/mp\.weixin\.qq\.com|weixin\.qq\.com/i, "微信公众号"],
    [/xiaohongshu\.com/i, "小红书"],
    [/bilibili\.com/i, "B站"],
    [/zhihu\.com/i, "知乎"],
    [/kuaishou\.com/i, "快手"],
  ];
  for (const [re, name] of socialHosts) if (links.some((l) => re.test(l))) social.push(name);

  const hasSitemap = sitemap.ok && /<urlset|<sitemapindex/i.test(sitemap.text);
  const robotsBlockAll = robots.ok && /^\s*disallow:\s*\/\s*$/im.test(robots.text) && !/^\s*allow:\s*\/\s*$/im.test(robots.text);
  const robotsOk = !robotsBlockAll;
  const robotsDetail = !robots.ok
    ? "未找到 robots.txt（默认允许抓取）"
    : robotsBlockAll
    ? "robots.txt 存在全站 Disallow: /"
    : /Bytespider|GPTBot|OAI-SearchBot|ClaudeBot|PerplexityBot/i.test(robots.text)
    ? "robots.txt 已单独声明 AI 爬虫规则"
    : "robots.txt 未禁止抓取";

  let fresh = false;
  let freshDetail = "未发现 12 个月内的更新信号";
  if (hasSitemap) {
    const mods = [...sitemap.text.matchAll(/<lastmod>([^<]+)<\/lastmod>/gi)].map((m) => m[1]);
    const latest = mods.sort().pop();
    if (latest) {
      const t = Date.parse(latest);
      if (!Number.isNaN(t)) {
        const days = Math.floor((Date.now() - t) / 86400000);
        fresh = days <= 365;
        freshDetail = `sitemap 最近更新 ${latest.slice(0, 10)}（${days} 天前）`;
      }
    }
  }
  if (!fresh) {
    const y = String(new Date().getFullYear());
    const y1 = String(new Date().getFullYear() - 1);
    if (text.includes(`${y}年`) || text.includes(`${y}-`) || text.includes(`${y1}年`) || (home.lastModified && Date.now() - Date.parse(home.lastModified) < 365 * 86400000)) {
      fresh = true;
      freshDetail = "首页出现近 12 个月的时间标记";
    }
  }

  const checks: SiteAuditCheck[] = [
    { key: "f1_home", group: "F1", label: "首页可访问", pass: true, detail: `HTTP ${home.status}，${Math.round(html.length / 1024)} KB` },
    { key: "f1_products", group: "F1", label: "产品/服务页存在", pass: hasProducts, detail: hasProducts ? "首页存在产品入口" : "未发现产品页链接" },
    { key: "f1_about", group: "F1", label: "关于页存在", pass: hasAbout, detail: hasAbout ? "首页存在关于/简介入口" : "未发现关于页链接" },
    { key: "f1_contact", group: "F1", label: "联系方式可见", pass: hasContact, detail: hasContact ? "页面含电话/邮箱/联系入口" : "未发现电话、邮箱或联系入口" },
    { key: "f1_https", group: "F1", label: "HTTPS", pass: isHttps, detail: isHttps ? "已启用 HTTPS" : "未启用 HTTPS" },
    { key: "f1_mobile", group: "F1", label: "移动端可读", pass: meta.hasViewport, detail: meta.hasViewport ? "已声明 viewport" : "缺少 viewport meta" },

    { key: "f2_sitemap", group: "F2", label: "有 sitemap", pass: hasSitemap, detail: hasSitemap ? "sitemap.xml 可访问" : "未找到有效 sitemap.xml" },
    { key: "f2_robots", group: "F2", label: "robots 允许抓取", pass: robotsOk, detail: robotsDetail },
    { key: "f2_jsonld", group: "F2", label: "结构化数据（JSON-LD/微数据）", pass: meta.jsonLd > 0 || /itemscope|itemtype/i.test(html), detail: meta.jsonLd > 0 ? `检测到 ${meta.jsonLd} 段 JSON-LD` : "未检测到 JSON-LD 或微数据" },
    { key: "f2_meta", group: "F2", label: "标题与描述语义清晰", pass: meta.title.length >= 6 && meta.description.length >= 20, detail: `标题 ${meta.title.length} 字符，描述 ${meta.description.length} 字符` },
    { key: "f2_text", group: "F2", label: "正文非纯图片", pass: text.length >= 500, detail: `首页正文约 ${text.length} 字` },

    { key: "f4_specs", group: "F4", label: "产品参数/服务范围明确", pass: /参数|规格|型号/.test(text) && hasProducts, detail: /参数|规格|型号/.test(text) ? "页面出现参数/规格/型号信息" : "未发现参数或规格描述" },
    { key: "f4_price", group: "F4", label: "价格或计费方式", pass: /价格|报价|￥|¥|计费|费用标准/.test(text), detail: /价格|报价|￥|¥|计费|费用标准/.test(text) ? "页面含价格/报价信息" : "未发现公开价格或计费说明" },
    { key: "f4_faq", group: "F4", label: "FAQ", pass: /FAQ|常见问题|问答/i.test(text), detail: /FAQ|常见问题|问答/i.test(text) ? "存在 FAQ 区块" : "未发现 FAQ" },
    { key: "f4_cases", group: "F4", label: "客户案例", pass: /案例|客户|合作医院|装机/.test(text), detail: /案例|客户|合作医院|装机/.test(text) ? "页面含客户/案例信息" : "未发现客户案例" },
    { key: "f4_fresh", group: "F4", label: "更新时间在 12 个月内", pass: fresh, detail: freshDetail },
  ];

  return {
    url,
    checkedAt,
    ok: true,
    status: home.status,
    checks,
    groups: { F1: countGroup(checks, "F1"), F2: countGroup(checks, "F2"), F4: countGroup(checks, "F4") },
    meta: { title: meta.title, description: meta.description, jsonLd: meta.jsonLd, social },
  };
}
