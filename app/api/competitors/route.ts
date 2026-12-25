import { NextResponse } from "next/server";
import { mutate, readDb } from "@/lib/db";
import { cleanNote, nextCompetitorId, withDerivedAliases } from "@/lib/competitors";
import type { CompetitorSeed } from "@/lib/types";
import { guardRequest } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const clean = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ");

/** 竞品列表（含备注与来源） */
export async function GET() {
  const db = await readDb();
  return NextResponse.json({ ok: true, competitors: db.competitors });
}

/**
 * 新增 / 编辑竞品
 * - 不带 id：新建竞品（origin=user）
 * - 带 id：修改名称 / 备注 / 所属产品；保留原有来源标记（手动添加 / 诊断发现）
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

  const id = clean(body.id);
  const name = clean(body.name);
  const note = cleanNote(body.note).slice(0, 1000);
  const rawPid = clean(body.productId);
  const productId: string | null = rawPid && rawPid !== "null" ? rawPid : null;
  if (!name) return NextResponse.json({ ok: false, error: "竞品名称不能为空" }, { status: 400 });
  if (name.length > 40) return NextResponse.json({ ok: false, error: "竞品名称请控制在 40 字以内" }, { status: 400 });

  try {
    const result = await mutate((db) => {
      if (productId && !db.products.some((p) => p.id === productId)) {
        return { error: "所属产品 / 服务不存在，请刷新后重试" };
      }
      const lower = name.toLowerCase();
      const pidOf = (c: CompetitorSeed) => c.productId ?? null;
      // 同名检查（同一产品/服务下不允许重名，排除自身；不同产品/服务可分别设置同名竞品）
      const dup = db.competitors.find(
        (c) => c.id !== id && c.name.toLowerCase() === lower && (pidOf(c) ?? null) === (productId ?? null)
      );
      if (dup) {
        return { error: `该产品/服务下已存在同名竞品「${dup.name}」` };
      }
      const existing = id ? db.competitors.find((c) => c.id === id) : undefined;
      if (id && !existing) return { error: "未找到该竞品，可能已被移除" };

      // 已手动添加 / 编辑为该竞品：从「竞品洞察」候选池移除同名或别名相同的疑似竞品
      if (Array.isArray(db.competitorCandidates) && db.competitorCandidates.length) {
        const keys = new Set([name, ...(withDerivedAliases(name, []) ?? [])].map((x) => x.toLowerCase()));
        db.competitorCandidates = db.competitorCandidates.filter(
          (c) =>
            !(
              (c.productId ?? null) === (productId ?? null) &&
              (keys.has(c.name.toLowerCase()) ||
                (c.aliases ?? []).some((a) => keys.has(a.toLowerCase())) ||
                c.name.toLowerCase() === name.toLowerCase())
            )
        );
      }


      // 手动添加 / 编辑该竞品时，解除此前的「已移除」记录，允许它重新被诊断识别
      db.dismissedCompetitors = (db.dismissedCompetitors ?? []).filter((n) => n !== lower);

      if (existing) {
        const nameChanged = existing.name !== name;
        existing.name = name;
        existing.note = note;
        existing.productId = productId;
        // 保留既有识别词（含诊断识别补充的简称），名称变更时补上新名称推导出的识别词
        existing.aliases = withDerivedAliases(name, existing.aliases);
        if (nameChanged && existing.origin !== "user") {
          existing.aliases = withDerivedAliases(name, []);
        }
        // 人工编辑视为已确认，后续调研只补空缺字段、不再标待完善
        existing.profileStatus = "enriched";
        return { competitor: existing };
      }

      // 新建：若用户手动输入的名字正是该产品/服务下诊断发现里的某个竞品，则直接提升它，避免重复
      const diagSame = db.competitors.find(
        (c) => c.origin !== "user" && c.name.toLowerCase() === lower && (pidOf(c) ?? null) === (productId ?? null)
      );
      if (diagSame) {
        diagSame.note = note || diagSame.note || "";
        diagSame.origin = "user";
        diagSame.productId = productId;
        diagSame.profileStatus = "enriched";
        delete diagSame.discoveredAt;
        delete diagSame.discoveredRunId;
        return { competitor: diagSame };
      }

      const item: CompetitorSeed = {
        id: nextCompetitorId(db.competitors),
        name,
        aliases: withDerivedAliases(name, []),
        note,
        origin: "user",
        productId,
        profileStatus: "enriched",
      };
      db.competitors.push(item);
      return { competitor: item };
    });

    if ("error" in result && result.error) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, competitor: result.competitor });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

/** 移除竞品（对标竞品或诊断发现的其他竞品均可移除） */
export async function DELETE(req: Request) {
  const bad = guardRequest(req, { requireJson: false });
  if (bad) return bad;
  const url = new URL(req.url);
  const id = clean(url.searchParams.get("id"));
  if (!id) return NextResponse.json({ ok: false, error: "缺少竞品 id" }, { status: 400 });
  try {
    let removed: CompetitorSeed | undefined;
    await mutate((db) => {
      removed = db.competitors.find((c) => c.id === id);
      db.competitors = db.competitors.filter((c) => c.id !== id);
      // 记下已移除的竞品名称：后续诊断自动识别时不再把它加回来（手动重新添加会解除）
      if (removed?.name) {
        const key = clean(removed.name).toLowerCase();
        const list = db.dismissedCompetitors ?? [];
        if (!list.includes(key)) db.dismissedCompetitors = [...list, key];
      }
    });
    if (!removed) return NextResponse.json({ ok: false, error: "未找到该竞品" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
