import type { AivoView, StateView } from "./view";

export type ActionHorizon = "短期" | "中期" | "长期";

export interface Action {
  level: "高" | "中" | "低";
  /** 落地周期：短期（快速见效）/ 中期（内容与信源建设）/ 长期（竞争壁垒与口碑沉淀） */
  horizon: ActionHorizon;
  sub?: string;
  title: string;
  desc: string;
  impact: string;
  expectedGain: number;
  expectedText: string;
}

const HORIZON_ORDER: Record<ActionHorizon, number> = { 短期: 0, 中期: 1, 长期: 2 };

/** 各子指标建议的落地周期：修复类→短期，内容/信源建设→中期，竞争格局/口碑→长期 */
const HORIZON_OF_SUB: Record<string, ActionHorizon> = {
  F1: "短期",
  F2: "短期",
  F4: "短期",
  V3: "短期",
  S3: "短期",
  S4: "短期",
  V1: "中期",
  V2: "中期",
  V4: "中期",
  F3: "中期",
  C2: "中期",
  C3: "中期",
  S1: "中期",
  S2: "中期",
  C1: "长期",
  C4: "长期",
};

const FALLBACK_ACTIONS: Record<ActionHorizon, { title: string; desc: string; impact: string }> = {
  短期: {
    title: "复核并夯实基础事实口径",
    desc: "定期核对官网、百科与企业信息平台上的公司全称、官网域名、产品型号与关键参数是否一致，发现偏差立即修正，避免模型引用过时或混淆信息。",
    impact: "守住事实准确度与口径一致性",
  },
  中期: {
    title: "围绕高意向问题持续补齐内容资产",
    desc: "按品牌 / 产品 / 场景三层问题，持续补充可被 AI 摘引的选型对比、参数说明、FAQ 与临床应用案例，并保持页面内容更新。",
    impact: "稳步扩大可引用内容覆盖面",
  },
  长期: {
    title: "长期沉淀权威信源与品牌口碑",
    desc: "持续积累百科词条、行业媒体、学会指南、客户案例与正向口碑，按季度复盘 AI 提及率、推荐位次与竞品差距，形成长期复利。",
    impact: "构建可持续的 AI 可见度壁垒",
  },
};

export interface ActionPlan {
  actions: Action[];
  projectedTotal: number;
  projectedGrade: string;
  total: number;
}

export function gradeOf(total: number): string {
  return total >= 90 ? "优秀" : total >= 75 ? "良好" : total >= 60 ? "及格" : "较差";
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** 用同一套 AIVO 公式做情景推演：把指定子指标替换为目标分后重算总分 */
export function scenarioTotal(aivo: AivoView, changes: Record<string, number>, foldOverride?: number): number {
  let total = 0;
  for (const dim of aivo.dims) {
    let raw = 0;
    for (const sub of dim.subs) {
      const s = changes[sub.code] ?? sub.score;
      raw += s * sub.weight;
    }
    let score = raw;
    if (dim.code === "V") score = raw * (foldOverride ?? dim.fold ?? 1);
    total += score * dim.weight;
  }
  return r1(total);
}

interface Candidate {
  sub: string;
  title: string;
  desc: string;
  impact: string;
  target: number;
  fold?: number;
}

function candidates(s: StateView, aivo: AivoView): Candidate[] {
  const subs = aivo.dims.flatMap((d) => d.subs);
  const by = (code: string) => subs.find((x) => x.code === code);
  const out: Candidate[] = [];
  const push = (code: string, target: number, title: string, desc: string, impact: string, fold?: number) => {
    const sub = by(code);
    if (!sub) return;
    if (target <= sub.score && fold === undefined) return;
    out.push({ sub: code, title, desc, impact, target: r1(Math.min(100, Math.max(0, target))), fold });
  };

  const wrongBrand = s.questions.filter((q) => q.type === "brand" && q.answered && q.accuracy !== null && q.accuracy < 80);
  const wrongIds = wrongBrand.map((q) => q.id).join("、");
  const failedChecks = (group: "F1" | "F2" | "F4") =>
    (s.siteAudit?.checks ?? []).filter((c) => c.group === group && !c.pass).map((c) => c.label);

  // ── V 可见度 ──
  if (by("V1")) {
    const v1 = by("V1")!;
    push(
      "V1",
      v1.score + 18,
      "提升品牌提及率：补齐无品牌场景内容",
      `当前整体提及率 ${v1.score}%，场景层 ${s.layers.scene.hit}/${s.layers.scene.total} 题提及。建议围绕 ICU 亚低温、手术室保温、术后肺康复等场景，产出「科室 + 操作流程 + 常见问题」类内容，并争取被第三方指南、媒体、问答引用。`,
      `提及率 ${v1.score}% → ${r1(Math.min(100, v1.score + 18))}%`
    );
  }
  if (by("V2")) {
    const v2 = by("V2")!;
    push(
      "V2",
      v2.score + 15,
      "提升推荐位次：打造可被直接引用的榜单/评测内容",
      "当前按位次折算的推荐分偏低。把型号、核心参数、资质证照做成结构化表格，并补充「品牌对比 / 选型指南 / 科室配置清单」类内容，让模型更愿意把你放在推荐清单靠前位置。",
      `推荐分 ${v2.score} → ${r1(Math.min(100, v2.score + 15))}`
    );
  }
  if (by("V3")) {
    const v3 = by("V3")!;
    const platforms = s.kpi.platforms;
    if (platforms < 4) {
      const next = platforms + 1;
      const nextFold = next >= 4 ? 1 : Math.round((0.6 + 0.4 * (next / 8)) * 100) / 100;
      push(
        "V3",
        v3.score,
        `仅接入 ${platforms} 个平台，接入第 ${next} 个平台即可放大可见度权重`,
        `AIVO 对可见度维度按平台覆盖度折算：当前 ${platforms}/8 平台，系数 ${aivo.dims[0].fold ?? 1}。接入第 ${next} 个平台（如 DeepSeek / Kimi / 通义）后系数升至 ${nextFold}，同时能看出不同模型的差异。`,
        `平台 ${platforms} → ${next}（折算 ×${aivo.dims[0].fold ?? 1} → ×${nextFold}）`,
        nextFold
      );
    }
  }
  if (by("V4")) {
    const v4 = by("V4")!;
    push(
      "V4",
      v4.score + 15,
      "提高引用可溯源率：让答案多引官网与权威源",
      "品牌被提及的回答中，部分回答没有引用官网或权威第三方信源。优先把官网产品页、资质页做成可被抓取的文字内容，并补全百科词条、企业信息平台与行业媒体报道。",
      `可溯源率 ${v4.score}% → ${r1(Math.min(100, v4.score + 15))}%`
    );
  }

  // ── F 基础完善度 ──
  const f1f = failedChecks("F1");
  if (by("F1")) push("F1", 100, `修复官网可用性问题（${f1f.length || "若干"} 项未通过）`, `官网诊断未通过：${f1f.join("、") || "未执行官网诊断"}。逐项修复后 F1 可直接拉满。`, `F1 ${by("F1")!.score} → 100`);
  const f2f = failedChecks("F2");
  if (by("F2")) push("F2", 100, `补齐机器可读性（${f2f.length || "若干"} 项未通过）`, `官网诊断未通过：${f2f.join("、") || "未执行官网诊断"}。sitemap、robots、JSON-LD、标题描述是模型读懂官网的前提。`, `F2 ${by("F2")!.score} → 100`);
  if (by("F3")) {
    const f3 = by("F3")!;
    push("F3", f3.score + 40, "补齐权威第三方信源", `权威信源存在度 ${f3.score}%（${f3.detail}）。优先补百科词条、行业媒体报道与问答/社区内容，并在官网挂出官方社媒矩阵与产品评测。`, `F3 ${f3.score} → ${r1(Math.min(100, f3.score + 40))}`);
  }
  const f4f = failedChecks("F4");
  if (by("F4")) push("F4", 100, `补齐官网内容完备度（${f4f.length || "若干"} 项未通过）`, `官网诊断未通过：${f4f.join("、") || "未执行官网诊断"}。补齐参数表、价格/计费说明、FAQ、客户案例与近期更新时间。`, `F4 ${by("F4")!.score} → 100`);

  // ── C 竞争优势 ──
  if (by("C1")) {
    const c1 = by("C1")!;
    if (c1.score < 60)
      push("C1", c1.score + 15, "提升品类题声量份额（SoV）", `品类题口径 SoV ${c1.score}%。竞品被引用的第三方信源更多，优先做竞品有而你没有的信源类型。`, `SoV ${c1.score}% → ${r1(Math.min(100, c1.score + 15))}%`);
  }
  if (by("C2")) {
    const c2 = by("C2")!;
    push("C2", c2.score + 25, "竞品同场时争取更靠前的推荐位", `含竞品样本中品牌推荐优先级得分 ${c2.score}。需要能直接对标的选型对比与临床价值内容。`, `推荐优先级 ${c2.score} → ${r1(Math.min(100, c2.score + 25))}`);
  }
  if (by("C3")) {
    const c3 = by("C3")!;
    push("C3", c3.score + 20, "强化差异化卖点的可引用表述", `仅 ${c3.score}% 的提及回答出现资质/型号/卖点等差异化信息。把「控温精度 ±0.1℃、双通道、ISO13485、高新技术企业」等做成短句结论，方便模型摘引。`, `差异化识别度 ${c3.score}% → ${r1(Math.min(100, c3.score + 20))}%`);
  }
  if (by("C4")) {
    const c4 = by("C4")!;
    if (c4.score < 90) push("C4", c4.score + 15, "降低被竞品压制的比例", `部分品类题中竞品排在品牌前或品牌缺席（${c4.detail}）。优先补对应场景的信源与案例。`, `竞品压制度 ${c4.score} → ${r1(Math.min(100, c4.score + 15))}`);
  }

  // ── S 舆情健康 ──
  if (by("S3")) {
    const s3 = by("S3")!;
    if (s3.score < 100 && wrongBrand.length)
      push("S3", 100, `修正品牌层被答错/答不全的 ${wrongBrand.length} 题事实`, `题号 ${wrongIds}。AI 已能说出品牌名，但关键事实（参数 / 官网 / 成立时间 / 型号）不准确，属于「被提及但不可信」。先把对应事实在官网结构化呈现，并校准知识库。`, `事实准确率 ${s3.score}% → 100%`);
  }
  if (by("S4")) {
    const s4 = by("S4")!;
    if (s4.score < 100) push("S4", 100, "消除同名实体与近似域名干扰", `回答中出现同名实体或近似域名干扰，导致实体归属不清晰。建议在官网、百科、企业信息平台统一「公司全称 + 官网域名 + 主营业务」的口径。`, `口径一致性 ${s4.score} → 100`);
  }
  if (by("S1")) {
    const s1 = by("S1")!;
    if (s1.score < 75) push("S1", s1.score + 15, "补充正向口碑与案例内容", `提及回答中正向情感占比偏低（${s1.detail}）。补充医院装机案例、客户评价与媒体报道。`, `正向占比 ${s1.score}% → ${r1(Math.min(100, s1.score + 15))}%`);
  }
  return out;
}

/** 基于 AIVO 子指标缺口生成优化建议，并用同一公式推算优化后的预计效果 */
export function buildActions(s: StateView): ActionPlan {
  const aivo = s.aivo;
  if (!s.run || !aivo) return { actions: [], projectedTotal: 0, projectedGrade: "—", total: 0 };

  const total = aivo.total;
  const subs = new Map(aivo.dims.flatMap((d) => d.subs.map((x) => [x.code, x] as const)));
  const dimWeight = new Map<string, number>();
  const dimFold = new Map<string, number>();
  aivo.dims.forEach((d) => {
    dimWeight.set(d.code, d.weight);
    dimFold.set(d.code, d.fold ?? 1);
  });
  const subDim = new Map<string, string>();
  aivo.dims.forEach((d) => d.subs.forEach((x) => subDim.set(x.code, d.code)));

  const plan = candidates(s, aivo)
    .map((c) => {
      const sub = subs.get(c.sub)!;
      const dimCode = subDim.get(c.sub)!;
      const changes: Record<string, number> = { [c.sub]: c.target };
      const gain = r1(scenarioTotal(aivo, changes, c.fold) - total);
      const effWeight = (dimWeight.get(dimCode) ?? 0) * (c.fold ?? dimFold.get(dimCode) ?? 1) * sub.weight;
      return { c, gain, effWeight, sub };
    })
    .filter((x) => x.gain >= 0.1)
    // 重要程度排序：预计提升越大越靠前；同分按权重、再按落地周期（短期优先）
    .sort(
      (a, b) =>
        b.gain - a.gain ||
        b.effWeight - a.effWeight ||
        HORIZON_ORDER[HORIZON_OF_SUB[a.c.sub] ?? "中期"] - HORIZON_ORDER[HORIZON_OF_SUB[b.c.sub] ?? "中期"]
    );

  const actions: Action[] = plan.map(({ c, gain }) => ({
    level: gain >= 2.5 ? "高" : gain >= 1.2 ? "中" : "低",
    horizon: HORIZON_OF_SUB[c.sub] ?? "中期",
    sub: c.sub,
    title: c.title,
    desc: c.desc,
    impact: c.impact,
    expectedGain: gain,
    expectedText: `预计 AIVO +${gain.toFixed(1)}（${c.impact}）`,
  }));

  // 每次诊断都要覆盖短期 / 中期 / 长期；某周期无指标缺口时补一条该周期的常态建设建议
  for (const h of ["短期", "中期", "长期"] as const) {
    if (actions.some((a) => a.horizon === h)) continue;
    const fb = FALLBACK_ACTIONS[h];
    actions.push({
      level: "低",
      horizon: h,
      title: fb.title,
      desc: fb.desc,
      impact: fb.impact,
      expectedGain: 0,
      expectedText: `长期维护项（${fb.impact}）`,
    });
  }
  actions.sort(
    (a, b) => b.expectedGain - a.expectedGain || HORIZON_ORDER[a.horizon] - HORIZON_ORDER[b.horizon]
  );

  const all: Record<string, number> = {};
  let foldOverride: number | undefined;
  plan.forEach(({ c }) => {
    all[c.sub] = c.target;
    if (c.fold !== undefined) foldOverride = c.fold;
  });
  const projectedTotal = plan.length ? scenarioTotal(aivo, all, foldOverride) : total;

  return { actions, projectedTotal, projectedGrade: gradeOf(projectedTotal), total };
}
