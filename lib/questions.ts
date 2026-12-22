import type { DB, QType, QuestionSeed } from "./types";

/** 问题绑定对象：产品/服务 id，或该固定标识表示绑定本品牌（null 表示不绑定） */
export const BRAND_BIND_ID = "__brand__";

export function isBrandBound(productId: string | null | undefined): boolean {
  return productId === BRAND_BIND_ID;
}

/** 问题方向（即原有三层基线）：品牌认知 / 产品认知 / 场景认知 */
export const DIRECTIONS: QType[] = ["brand", "product", "scene"];

export const DIRECTION_LABEL: Record<QType, string> = {
  brand: "品牌认知",
  product: "产品认知",
  scene: "场景认知",
};

export const DIRECTION_DESC: Record<QType, string> = {
  brand: "已知品牌后，AI 答得对不对",
  product: "不含品牌词的品类推荐",
  scene: "场景问题能否进入方案",
};

/** 选题类型（下拉选择，固定枚举；后续调整由后台统一维护） */
export const TOPIC_TYPES = [
  "品牌介绍",
  "产品推荐",
  "参数性能",
  "品牌对比",
  "场景方案",
  "选购指南",
  "价格费用",
  "资质合规",
  "案例口碑",
  "售后服务",
  "行业科普",
] as const;

export type TopicType = (typeof TOPIC_TYPES)[number];

export const DEFAULT_WEIGHT: Record<QType, number> = { brand: 1, product: 1.2, scene: 1.1 };

/** 未选题型时按问题方向给出的默认选项（仅用于新增行的初始值） */
export const DEFAULT_TOPIC_BY_DIRECTION: Record<QType, TopicType> = {
  brand: "品牌介绍",
  product: "产品推荐",
  scene: "场景方案",
};

/** v2 基线 41 题的历史默认选题类型与目标人群（旧数据迁移补全用；用户可随时在线修改） */
export const LEGACY_QUESTION_META: Record<string, { topicType: TopicType; audience: string }> = {
  B1: { topicType: "品牌介绍", audience: "通用 · 首次了解本品牌的采购 / 合作方" },
  B2: { topicType: "参数性能", audience: "设备科 / ICU · 控温精度参数核实" },
  B3: { topicType: "品牌介绍", audience: "通用 · 官网地址查证" },
  B4: { topicType: "品牌介绍", audience: "通用 · 企业背景与资质核实" },
  B5: { topicType: "参数性能", audience: "呼吸科 / 康复科 · 排痰机型号选型" },
  B6: { topicType: "资质合规", audience: "医院招标 / 采购 · 供应商资质审核" },
  B7: { topicType: "售后服务", audience: "已购用户 / 经销商 · 售后报修" },
  B8: { topicType: "案例口碑", audience: "医院客户 · 装机案例参考" },
  B9: { topicType: "品牌对比", audience: "医院采购 · 品牌比选" },
  B10: { topicType: "资质合规", audience: "手术室 / 设备科 · 器械管理类别确认" },
  T1: { topicType: "产品推荐", audience: "ICU / 神经外科 · 亚低温治疗设备选型" },
  T2: { topicType: "参数性能", audience: "设备科 / ICU · 高精度控温参数选型" },
  T3: { topicType: "产品推荐", audience: "神经内科 / ICU · 亚低温治疗方案设备" },
  T4: { topicType: "产品推荐", audience: "手术室 / ICU · 医用控温毯选型" },
  T5: { topicType: "产品推荐", audience: "设备科 / 采购 · 国产品牌比选" },
  S1: { topicType: "产品推荐", audience: "手术室 / 麻醉科 · 升温毯品牌选型" },
  S2: { topicType: "选购指南", audience: "手术室 · 保温毯型号选型" },
  S3: { topicType: "产品推荐", audience: "手术室 / 设备科 · 充气式升温毯比选" },
  S4: { topicType: "选购指南", audience: "医院采购 · 升温系统国产选型" },
  S5: { topicType: "选购指南", audience: "手术室 / 护理部 · 患者保温设备选购" },
  P1: { topicType: "产品推荐", audience: "呼吸科 / 康复科 · 排痰机品牌选型" },
  P2: { topicType: "产品推荐", audience: "ICU / 呼吸科 · 全胸式排痰机选型" },
  P3: { topicType: "产品推荐", audience: "呼吸科 / 康复科 · 背心式排痰机比选" },
  P4: { topicType: "产品推荐", audience: "设备科 / 采购 · 排痰机品牌排名参考" },
  P5: { topicType: "产品推荐", audience: "呼吸科 / ICU · 气道清除系统选型" },
  T6: { topicType: "场景方案", audience: "ICU 医护 · 高热患者物理降温" },
  T7: { topicType: "场景方案", audience: "心外科 / 麻醉科 · 术中脑保护降温" },
  T8: { topicType: "场景方案", audience: "神经内科 / ICU 医护 · 亚低温治疗操作" },
  T9: { topicType: "场景方案", audience: "肿瘤科 / 热疗中心 · 热疗体温管理" },
  T10: { topicType: "场景方案", audience: "新生儿科 / NICU · 温控设备配置" },
  S6: { topicType: "场景方案", audience: "手术室 / 麻醉科 · 术中低体温预防" },
  S7: { topicType: "场景方案", audience: "手术室护理 · 患者保温措施" },
  S8: { topicType: "场景方案", audience: "麻醉科 / 老年科 · 围手术期保暖" },
  S9: { topicType: "场景方案", audience: "麻醉科 / PACU · 复苏室设备配置" },
  S10: { topicType: "场景方案", audience: "手术室 / 输液室 · 液体加温" },
  S10B: { topicType: "场景方案", audience: "急诊 / 院前急救 · 转运途中保温" },
  P6: { topicType: "场景方案", audience: "老年科 / 长期卧床照护 · 排痰困难" },
  P7: { topicType: "场景方案", audience: "呼吸科 / 慢阻肺患者 · 气道清理" },
  P8: { topicType: "场景方案", audience: "ICU 医护 · 机械通气气道廓清" },
  P9: { topicType: "场景方案", audience: "外科 / 胸外科 · 术后肺不张预防" },
  P10: { topicType: "场景方案", audience: "儿科 / NICU · 儿童安全排痰" },
};

export function isTopicType(v: unknown): v is TopicType {
  return typeof v === "string" && (TOPIC_TYPES as readonly string[]).includes(v);
}

export function fallbackTopic(type: QType): TopicType {
  return DEFAULT_TOPIC_BY_DIRECTION[type] ?? "品牌介绍";
}

/** 旧数据补全：确保每题都有问题方向、选题类型、绑定产品、目标人群及场景字段 */
export function fillQuestionDefaults(q: QuestionSeed): QuestionSeed {
  const type: QType = DIRECTIONS.includes(q.type) ? q.type : "brand";
  const legacy = LEGACY_QUESTION_META[q.id];
  const topic = isTopicType(q.topicType) ? q.topicType : legacy?.topicType ?? fallbackTopic(type);
  return {
    ...q,
    type,
    text: typeof q.text === "string" ? q.text : "",
    productId: q.productId ?? null,
    weight: Number.isFinite(q.weight) ? q.weight : DEFAULT_WEIGHT[type],
    enabled: q.enabled !== false,
    topicType: topic,
    audience: typeof q.audience === "string" ? q.audience : legacy?.audience ?? "",
  };
}

/** 按问题方向排序（品牌认知 → 产品认知 → 场景认知），同一方向内保持原有先后顺序 */
export function sortQuestionsByDirection<T extends { type: QType }>(list: T[]): T[] {
  const rank: Record<QType, number> = { brand: 0, product: 1, scene: 2 };
  return list
    .map((q, i) => ({ q, i }))
    .sort((a, b) => (rank[a.q.type] ?? 9) - (rank[b.q.type] ?? 9) || a.i - b.i)
    .map((x) => x.q);
}

/** 数据迁移：问题集逐题补齐新字段，保留已有内容；已删除产品的绑定自动置为「不绑定」；按问题方向排序 */
export function normalizeQuestionsForDb(list: unknown, productIds?: string[]): QuestionSeed[] {
  if (!Array.isArray(list)) return [];
  const productSet = productIds ? new Set(productIds) : null;
  const out = list
    .map((raw) => (raw && typeof raw === "object" ? fillQuestionDefaults(raw as QuestionSeed) : null))
    .filter((q): q is QuestionSeed => !!q && typeof q.id === "string" && !!q.id)
    .map((q) =>
      productSet && q.productId && q.productId !== BRAND_BIND_ID && !productSet.has(q.productId)
        ? { ...q, productId: null }
        : q
    );
  return sortQuestionsByDirection(out);
}

/** 为新题生成不冲突的序号：Q + 递增数字 */
export function nextQuestionId(taken: Set<string>): string {
  let max = 0;
  for (const id of taken) {
    const nums = id.match(/\d+/g);
    if (nums) for (const n of nums) max = Math.max(max, Number(n) || 0);
  }
  let n = max + 1;
  while (taken.has(`Q${n}`)) n += 1;
  const id = `Q${n}`;
  taken.add(id);
  return id;
}

export interface QuestionInput {
  id?: string;
  type?: string;
  text?: string;
  topicType?: string;
  productId?: string | null;
  audience?: string;
}

export interface SaveResult {
  questions: QuestionSeed[];
  removedAnswers: number;
}

/**
 * 保存前校验并归一化：
 * - 问题方向只能是 brand / product / scene
 * - GEO 场景问题必填
 * - 选题类型必须是下拉枚举之一
 * - 绑定对象必须是当前存在的产品 id 或品牌绑定标识，否则置空
 * - 已存在的题目保留权重、启用状态与事实校验规则；新题生成序号并给默认权重
 */
export function prepareQuestions(
  input: unknown,
  existing: QuestionSeed[],
  productIds: string[]
): QuestionSeed[] {
  if (!Array.isArray(input)) throw new Error("提交格式错误：questions 应为数组");
  // 允许提交空数组：问题集可以全部清空（0 题）

  const byId = new Map(existing.map((q) => [q.id, q]));
  const taken = new Set(existing.map((q) => q.id));
  const productSet = new Set(productIds);
  const out: QuestionSeed[] = [];
  const seenIds = new Set<string>();

  input.forEach((raw, idx) => {
    const r = (raw ?? {}) as QuestionInput;
    const rowNo = idx + 1;
    const type = r.type;
    if (type !== "brand" && type !== "product" && type !== "scene") {
      throw new Error(`第 ${rowNo} 行：请选择问题方向（品牌认知 / 产品认知 / 场景认知）`);
    }
    const text = String(r.text ?? "").trim();
    if (!text) throw new Error(`第 ${rowNo} 行：GEO 场景问题不能为空`);
    const topicType = String(r.topicType ?? "").trim();
    if (!isTopicType(topicType)) throw new Error(`第 ${rowNo} 行：请选择选题类型`);
    const rawPid = typeof r.productId === "string" && r.productId ? r.productId : null;
    const productId = rawPid && (rawPid === BRAND_BIND_ID || productSet.has(rawPid)) ? rawPid : null;
    const audience = String(r.audience ?? "").trim();

    let id = String(r.id ?? "").trim();
    if (id) {
      if (seenIds.has(id)) throw new Error(`第 ${rowNo} 行：序号 ${id} 重复`);
    } else {
      id = nextQuestionId(taken);
    }
    seenIds.add(id);

    const old = byId.get(id);
    out.push({
      id,
      type,
      text,
      productId,
      weight: old && old.type === type ? old.weight : DEFAULT_WEIGHT[type],
      enabled: old ? old.enabled !== false : true,
      expect: old?.expect,
      topicType,
      audience,
    });
  });

  // 保存后统一按问题方向排序：新增题自然落在相同问题方向的末尾，序号（页面展示）随之连续重排
  return sortQuestionsByDirection(out);
}

/** 是否锁定前端编辑（后续可只允许后台修改）：环境变量或系统设置任一开启即锁定 */
export function isQuestionEditLocked(db: Pick<DB, "settings">): boolean {
  if (process.env.BASELINE_EDIT_LOCKED === "1" || process.env.QUESTION_EDIT_LOCKED === "1") return true;
  return db.settings.questionEditLocked === true;
}
