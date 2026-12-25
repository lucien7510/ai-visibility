import { deriveFacts } from "./kb";
import { engineKey } from "./platform-keys";
import { callEngineModel } from "./model-call";
import { ARTICLE_LIMITS } from "./article-limits";
import type { DB, EngineConfig, QuestionSeed } from "./types";

/** 默认系统提示词：用户可在生成界面修改 */
export const DEFAULT_ARTICLE_SYSTEM_PROMPT = "请严格根据品牌知识库生成，禁止幻觉。生成文字中的配图只能从知识库中获取，或使用知识库图片按要求生成。";

export interface ArticleGenerateInput {
  /** 系统提示词（约束 AI 内容），空则用默认值 */
  systemPrompt?: string;
  /** 选中的产品/服务 id；空数组=全部 */
  productIds?: string[];
  /** 选中的题目 id；空数组=不引用题目 */
  questionIds?: string[];
  /** 图片引用：由前端提供文件名 + 用户填写的说明 */
  images?: { name: string; note?: string }[];
  /** 视频引用：由前端提供文件名 + 用户填写的说明 */
  videos?: { name: string; note?: string }[];
  /** 指定引擎 id；空则自动选第一个已配置且启用的引擎 */
  engineId?: string;
  /** 文章主题 / 补充要求（可选） */
  topic?: string;
}

export interface ArticleGenerateResult {
  ok: boolean;
  text?: string;
  engine?: { id: string; name: string; model: string };
  error?: string;
  usage?: { input: number; output: number };
  latencyMs?: number;
}

function pickEngine(db: DB, engineId?: string): EngineConfig | null {
  const usable = (e: EngineConfig) => e.enabled !== false && !!engineKey(db, e).trim();
  if (engineId) return db.engines.find((e) => e.id === engineId && usable(e)) ?? null;
  return db.engines.find(usable) ?? null;
}

/** 把知识库整理成供生成用的上下文：只取已确认的事实，避免把待填项喂给模型 */
function buildKnowledge(db: DB, productIds: string[]): string {
  const facts = deriveFacts(db).filter((f) => f.status === "confirmed" && f.value.trim());
  const byGroup = new Map<string, string[]>();
  for (const f of facts) {
    const arr = byGroup.get(f.group) ?? [];
    arr.push(`- ${f.key}：${f.value}`);
    byGroup.set(f.group, arr);
  }
  const lines: string[] = ["【品牌知识库（已确认事实）】"];
  for (const [group, arr] of byGroup) {
    lines.push(`\n· ${group}`);
    lines.push(...arr);
  }

  const selected = productIds.length
    ? db.products.filter((p) => productIds.includes(p.id))
    : db.products;
  if (selected.length) {
    lines.push("\n【产品 / 服务详情】");
    for (const p of selected) {
      lines.push(`\n▸ ${p.name}（${p.kind === "service" ? "服务" : "产品"}）`);
      if (p.summary) lines.push(`  简介：${p.summary}`);
      if (p.details) lines.push(`  详情：${p.details}`);
      if ((p.models ?? []).length) lines.push(`  型号：${p.models.join("、")}`);
      if ((p.aliases ?? []).length) lines.push(`  别名：${p.aliases.join("、")}`);
      if ((p.highlights ?? []).length) lines.push(`  亮点：${p.highlights.join("；")}`);
      if (p.certNo) lines.push(`  许可编号：${p.certNo}`);
      for (const s of p.specs ?? []) if (s.key && s.value) lines.push(`  ${s.key}：${s.value}`);
      for (const img of p.images ?? []) lines.push(`  配图：${img.name}`);
    }
  }
  return lines.join("\n");
}

function buildQuestions(db: DB, questionIds: string[]): string {
  if (!questionIds.length) return "";
  const qs: QuestionSeed[] = db.questions.filter((q) => questionIds.includes(q.id));
  if (!qs.length) return "";
  const lines = ["\n【目标问题（文章需覆盖这些用户提问场景）】"];
  qs.forEach((q, i) => lines.push(`${i + 1}. [${q.type}] ${q.text}`));
  return lines.join("\n");
}

type MediaInput = { name: string; note?: string };

/** 前端选中的素材 + 知识库素材合并去重（同名以选中项为准，补齐说明） */
function mergeMedia(picked: MediaInput[] | undefined, auto: { name: string; note?: string }[]): MediaInput[] {
  const map = new Map<string, MediaInput>();
  for (const m of picked ?? []) {
    if (m?.name && !map.has(m.name)) map.set(m.name, { name: m.name, note: m.note });
  }
  for (const m of auto) {
    if (!m.name) continue;
    const exist = map.get(m.name);
    if (!exist) map.set(m.name, m);
    else if (!exist.note && m.note) map.set(m.name, { name: exist.name, note: m.note });
  }
  return Array.from(map.values());
}

function buildImages(images: MediaInput[]): string {
  if (!images.length) return "";
  const lines = ["\n【可用配图（在文章中以「配图建议：文件名」标注位置）】"];
  for (const img of images) {
    lines.push(`- ${img.name}${img.note ? `：${img.note}` : ""}`);
  }
  return lines.join("\n");
}

function buildVideos(videos: MediaInput[]): string {
  if (!videos.length) return "";
  const lines = ["\n【可用视频（在文章中单独一行以「视频建议：文件名」标注插入位置）】"];
  for (const v of videos) {
    lines.push(`- ${v.name}${v.note ? `：${v.note}` : ""}`);
  }
  return lines.join("\n");
}

/** 组装完整提示词：系统约束在前，知识库居中，生成要求收尾 */
export function buildArticlePrompt(db: DB, input: ArticleGenerateInput): string {
  const system = (input.systemPrompt ?? "").trim() || DEFAULT_ARTICLE_SYSTEM_PROMPT;
  // 素材来源：前端选中的产品图片 / 视频 + 品牌宣传资料里的图片 / 视频（自动纳入）
  const autoImages: MediaInput[] = [];
  const autoVideos: MediaInput[] = [];
  for (const a of db.brand.assets ?? []) {
    if (!a.name) continue;
    const note = a.category ? `品牌资料·${a.category}` : "品牌资料";
    if (a.kind === "image") autoImages.push({ name: a.name, note });
    else if (a.kind === "video") autoVideos.push({ name: a.name, note });
  }
  const allImages = mergeMedia(input.images, autoImages);
  const allVideos = mergeMedia(input.videos, autoVideos);
  const parts: string[] = [
    system,
    "",
    "你是品牌的 GEO 宣传内容撰稿人。请基于以下知识库，撰写一篇结构清晰、可用于发布的宣传文章。",
    "",
    buildKnowledge(db, input.productIds ?? []),
    buildQuestions(db, input.questionIds ?? []),
    buildImages(allImages),
    buildVideos(allVideos),
  ];
  if (input.topic?.trim()) parts.push(`\n【本次主题 / 补充要求】\n${input.topic.trim()}`);
  parts.push(
    "\n【写作要求】",
    "1. 只使用知识库中已确认的事实，不得编造数据、案例、资质或客户名称。",
    "2. 知识库未提供的信息不要写；如某方面信息缺失，可省略该段，不要臆测补全。",
    "3. 语言专业、客观，避免绝对化用语和夸大承诺。",
    "4. 使用 Markdown 格式，包含标题、小标题与段落；按需在合适位置插入「配图建议：文件名」。",
    "5. 如使用了视频，在合适位置单独一行写「视频建议：文件名」标注插入位置，用于展示产品演示、操作过程或场景实拍；没有提供的视频不要编造。",
    "6. 篇幅 800–1500 字。"
  );
  return parts.join("\n");
}

export async function generateArticle(db: DB, input: ArticleGenerateInput): Promise<ArticleGenerateResult> {
  const engine = pickEngine(db, input.engineId);
  if (!engine) {
    return { ok: false, error: "没有可用的模型引擎，请先在「系统设置」配置并启用至少一个平台" };
  }
  const key = engineKey(db, engine).trim();
  if (!key) return { ok: false, error: "所选引擎未配置 API Key" };

  const question = buildArticlePrompt(db, input);
  if (question.length > ARTICLE_LIMITS.promptTotalChars) {
    return {
      ok: false,
      error: `提示词总长度超出上限（当前 ${question.length} 字符，上限 ${ARTICLE_LIMITS.promptTotalChars} 字符）：请精简知识库内容或缩短系统提示词`,
    };
  }
  try {
    const r = await callEngineModel(engine, key, question, {
      search: false,
      temperature: Math.min(Math.max(db.settings.temperature ?? 0.3, 0.1), 0.8),
      arkBaseUrl: db.settings.arkBaseUrl,
      timeoutMs: 180_000,
    });
    if (!r.text?.trim()) return { ok: false, error: "模型返回内容为空" };
    return {
      ok: true,
      text: r.text.trim(),
      engine: { id: engine.id, name: engine.name, model: engine.model },
      usage: { input: r.usage.input, output: r.usage.output },
      latencyMs: r.latencyMs,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
