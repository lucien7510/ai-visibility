import { buildBrandOrder, selfTermsOf } from "./brands";
import type { DB, QType } from "./types";
import { fmtCST } from "./view";

export interface SharedSnapshotView {
  id: string;
  qid: string;
  question: string;
  answer: string;
  /** 完整时间（北京时间 YYYY-MM-DD HH:mm） */
  at: string;
  /** 展示用日期（北京时间 YYYY年M月D日） */
  dateLabel: string;
  engineId: string;
  engineName: string;
  model: string;
  type: QType;
  mentioned: boolean;
  rank: number | null;
  citations: { url: string; title: string; domain: string }[];
}

/**
 * 按快照 id（即回答 id）从数据库原文重建分享视图：
 * 只读取该条回答真实落库的正文与引用，不依赖该平台当前是否启用 / 是否最新一轮，
 * 保证分享链接长期有效且内容不被改写。
 */
export function buildSharedSnapshot(db: DB, snapshotId: string): SharedSnapshotView | null {
  const answer = db.answers.find((a) => a.id === snapshotId && !a.error && !!a.text?.trim());
  if (!answer) return null;
  const q = db.questions.find((x) => x.id === answer.qid);
  const eng = db.engines.find((e) => e.id === answer.engineId);
  const text = String(answer.text ?? "");
  const lower = text.toLowerCase();
  const mentioned = selfTermsOf(db).some((t) => t.length >= 2 && lower.includes(t.toLowerCase()));
  const order = buildBrandOrder(text, db);
  const selfIdx = order.findIndex((x) => x.isSelf);
  const rank = mentioned && selfIdx >= 0 ? selfIdx + 1 : null;
  const at = fmtCST(answer.createdAt || answer.id);
  const citations = (answer.citations ?? [])
    .filter((c) => !!c?.url)
    .map((c) => ({
      url: String(c.url),
      title: String(c.title ?? "").trim(),
      domain: String(c.domain ?? "").trim(),
    }));
  return {
    id: answer.id,
    qid: answer.qid,
    question: q?.text ?? answer.qid,
    answer: text,
    at,
    dateLabel: at.slice(0, 10).replace(/-/g, "年").replace(/^(\d{4})年(\d{2})年(\d{2})$/, "$1年$2月$3日"),
    engineId: answer.engineId,
    engineName: eng?.name ?? answer.engineId,
    model: eng?.model ?? answer.model ?? "",
    type: (q?.type ?? "product") as QType,
    mentioned,
    rank,
    citations,
  };
}
