import { NextResponse } from "next/server";
import { pruneResolvedCandidates } from "@/lib/candidates";
import { cleanNote, nextCompetitorId, withDerivedAliases } from "@/lib/competitors";
import { mutate } from "@/lib/db";
import { guardRequest } from "@/lib/api-guard";
import type { CompetitorSeed } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const clean = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ");

/**
 * 竞品洞察操作：
 * - action=add：把候选一键添加为竞品（手动确认，纳入当前产品/服务竞品列表并从候选池移除）
 * - action=ignore：忽略该疑似竞品（移出候选池并加入已忽略列表，后续自动识别/诊断不再提醒）
 */
export async function POST(req: Request) {
  const bad = guardRequest(req);
  if (bad) return bad;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }
  const action = clean(body.action);
  const id = clean(body.id);
  if (!id || (action !== "add" && action !== "ignore")) {
    return NextResponse.json({ ok: false, error: "参数错误：需要 id 与 action(add|ignore)" }, { status: 400 });
  }
  try {
    const result = await mutate((d) => {
      const list = d.competitorCandidates ?? [];
      const cand = list.find((c) => c.id === id);
      if (!cand) return { error: "未找到该疑似竞品，可能已处理或已过期", status: 404 as const };

      if (action === "ignore") {
        d.competitorCandidates = list.filter((c) => c.id !== id);
        const key = clean(cand.name).toLowerCase();
        const dismissed = d.dismissedCompetitors ?? [];
        if (key && !dismissed.includes(key)) d.dismissedCompetitors = [...dismissed, key];
        return { ok: true as const, ignored: cand.name };
      }

      const productId = cand.productId ?? null;
      if (productId && !d.products.some((p) => p.id === productId)) {
        return { error: "所属产品 / 服务不存在，请刷新后重试", status: 400 as const };
      }
      const lower = cand.name.toLowerCase();
      // 同产品下已存在同名竞品：直接移出候选并返回已有竞品
      const dup = d.competitors.find(
        (c) => c.name.toLowerCase() === lower && (c.productId ?? null) === productId
      );
      d.competitorCandidates = list.filter((c) => c.id !== id);
      if (dup) return { ok: true as const, competitor: dup, existed: true as const };

      // 手动确认添加：解除此前的忽略记录
      const nameKey = lower;
      d.dismissedCompetitors = (d.dismissedCompetitors ?? []).filter((n) => n !== nameKey);
      const item: CompetitorSeed = {
        id: nextCompetitorId(d.competitors),
        name: clean(cand.name),
        aliases: withDerivedAliases(cand.name, cand.aliases ?? []),
        note: cleanNote(cand.note ?? "").slice(0, 1000),
        origin: "user",
        productId,
        profileStatus: "enriched",
      };
      if (cand.models?.length) item.models = cand.models.slice(0, 6);
      if (cand.website) item.website = cand.website.slice(0, 120);
      d.competitors.push(item);
      pruneResolvedCandidates(d);
      return { ok: true as const, competitor: item, existed: false as const };
    });
    if ("error" in result && result.error) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status ?? 400 });
    }
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

