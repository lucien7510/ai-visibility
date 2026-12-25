import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";
import { askArk } from "@/lib/providers/ark";
import { checkApiRequest, createLimiter } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 该接口会调用方舟模型：每小时最多 10 次、间隔 5 秒、并发 1 */
const limiter = createLimiter("kb-keywords", { label: "关键词拓展", perHour: 10, minIntervalMs: 5_000 });

/** 已有关键词的输入上限：防止通过 existing 塞超长文本放大提示词 */
const EXISTING_MAX_COUNT = 100;
const EXISTING_MAX_CHARS = 40;

function reject(status: number, error: string, retryAfterSec?: number) {
  return NextResponse.json(
    { ok: false, error },
    { status, headers: retryAfterSec ? { "Retry-After": String(retryAfterSec) } : undefined }
  );
}

function parseKeywords(text: string): string[] {
  const cleaned = text.replace(/```json|```/gi, "").trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start >= 0 && end > start) {
    try {
      const arr = JSON.parse(cleaned.slice(start, end + 1));
      if (Array.isArray(arr)) return arr.map((x) => String(x ?? "").trim()).filter(Boolean);
    } catch {
      /* fallthrough */
    }
  }
  // 兜底：按行 / 逗号拆分
  return cleaned
    .split(/[\n,，、;；]+/)
    .map((s) => s.replace(/^[\s\d.\-*•"“”'‘’]+|["“”'‘’。]+$/g, "").trim())
    .filter((s) => s.length >= 2 && s.length <= 24 && !/[{}[\]]/.test(s));
}

/** AI 一键拓展核心关键词：结合品牌档案与产品信息生成候选词，不直接落库，由前端确认后保存 */
export async function POST(req: Request) {
  // 请求头防护：JSON 格式 / 同源校验 / 请求体大小
  const head = checkApiRequest(req);
  if (!head.ok) return reject(head.status, head.error, head.retryAfterSec);

  let body: { existing?: unknown } = {};
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === "object") body = parsed as { existing?: unknown };
  } catch {
    body = {};
  }

  // 字段上限：existing 条数与单条长度
  if (Array.isArray(body.existing)) {
    if (body.existing.length > EXISTING_MAX_COUNT) {
      return reject(400, `已有关键词数量过多：最多 ${EXISTING_MAX_COUNT} 个`);
    }
    for (const x of body.existing) {
      if (String(x ?? "").length > EXISTING_MAX_CHARS) {
        return reject(400, `单个关键词过长：最多 ${EXISTING_MAX_CHARS} 字符`);
      }
    }
  }

  // 限流：每小时次数 + 最小间隔 + 并发锁
  const slot = limiter.acquire();
  if (!slot.ok) return reject(slot.status, slot.error, slot.retryAfterSec);

  try {
    const db = await readDb();
    const key = db.settings.arkApiKey;
    if (!key) {
      return reject(400, "尚未配置火山方舟 API Key，请先到「系统设置」填写后再使用 AI 拓展");
    }
    const existing: string[] = Array.isArray(body.existing)
      ? body.existing.map((x: unknown) => String(x ?? "").trim()).filter(Boolean)
      : db.brand.keywords ?? [];
    const engine = db.engines.find((e) => e.enabled) ?? db.engines[0];
    const model = engine?.model ?? "doubao-seed-2-1-lite";
    const b = db.brand;
    const products = db.products
      .filter((p) => p.status === "active")
      .map((p) => {
        const specs = p.specs
          .filter((s) => !/注册证号|许可编号/.test(s.key))
          .slice(0, 8)
          .map((s) => `${s.key} ${s.value}`)
          .join("，");
        const models = p.models ?? [];
        const aliases = p.aliases ?? [];
        return `- ${p.name}${aliases.length ? `（别名：${aliases.join("、")}）` : ""}${models.length ? `（${models.join("、")}）` : ""}｜简介：${p.summary || "无"}｜参数：${specs || "无"}`;
      })
      .join("\n");

    const prompt = [
      "你是 GEO（生成式引擎优化）关键词策略专家，负责让品牌在 AI 搜索与问答中被正确关联到品类词、技术词和场景词。",
      "请根据下面的企业信息，提炼 12 个「核心关键词」，用于监测品牌在 AI 中的可见度。",
      "要求：",
      "1. 覆盖三类：品类词（用户会直接搜索的产品品类）、技术/参数词（如 控温精度、亚低温治疗）、场景词（如 ICU、手术室低体温）。",
      "2. 每个关键词 2–10 个汉字或常见英文缩写，不要带标点、不要编号、不要解释。",
      "3. 不要重复已有关键词或其明显的同义重复。",
      "4. 只输出 JSON 字符串数组，例如 [\"医用控温仪\",\"亚低温治疗仪\"]，不要输出其他文字。",
      "",
      `企业：${b.name}（品牌简称：${b.shortName}，行业：${b.industry}，地区：${b.region}）`,
      `简介：${b.intro}`,
      b.description ? `详细介绍：${b.description}` : "",
      `产品与服务：\n${products || "- 暂无"}`,
      `已有关键词：${existing.length ? existing.join("、") : "无"}`,
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const r = await askArk({
        apiKey: key,
        baseUrl: db.settings.arkBaseUrl,
        model,
        question: prompt,
        search: false,
        temperature: 0.4,
        timeoutMs: 120000,
      });
      const existSet = new Set(existing.map((k) => k.toLowerCase()));
      const seen = new Set<string>();
      const keywords: string[] = [];
      for (const k of parseKeywords(r.text)) {
        const clean = k.replace(/^\d+[.、\s]+/, "").trim();
        if (!clean || clean.length < 2 || clean.length > 24) continue;
        const low = clean.toLowerCase();
        if (existSet.has(low) || seen.has(low)) continue;
        seen.add(low);
        keywords.push(clean);
        if (keywords.length >= 12) break;
      }
      if (!keywords.length) {
        return NextResponse.json({ ok: false, error: "AI 未返回可用关键词，请稍后重试" }, { status: 502 });
      }
      return NextResponse.json({ ok: true, keywords, model });
    } catch (e) {
      return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "AI 拓展失败" }, { status: 502 });
    }
  } finally {
    limiter.release();
  }
}
