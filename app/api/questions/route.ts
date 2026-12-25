import { NextResponse } from "next/server";
import { mutate, readDb } from "@/lib/db";
import { isQuestionEditLocked, prepareQuestions } from "@/lib/questions";
import { guardRequest } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

class LockedError extends Error {}

/** 读取问题集基线（后续后台编辑可用同一接口取原始数据） */
export async function GET() {
  const db = await readDb();
  return NextResponse.json({
    ok: true,
    locked: isQuestionEditLocked(db),
    questions: db.questions,
    products: db.products.map((p) => ({ id: p.id, name: p.name, kind: p.kind })),
  });
}

/**
 * 保存问题集基线（整表提交）：
 * 可在线编辑 序号 / 问题方向 / GEO 场景问题 / 选题类型 / 绑定品牌 / 产品服务 / 目标人群及场景。
 * 当系统设置或环境变量锁定后，接口拒绝前端修改（仅后台可直接改库）。
 */
export async function POST(req: Request) {
  const bad = guardRequest(req);
  if (bad) return bad;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "无效的请求体" }, { status: 400 });
  }
  try {
    const res = await mutate((db) => {
      if (isQuestionEditLocked(db)) {
        throw new LockedError("问题集基线当前已设为「仅后台可编辑」，请先在系统设置中开启前端编辑");
      }
      const next = prepareQuestions(
        (body as { questions?: unknown }).questions,
        db.questions,
        db.products.map((p) => p.id)
      );

      const prevById = new Map(db.questions.map((q) => [q.id, q]));
      const nextById = new Map(next.map((q) => [q.id, q]));
      // 删除的题目、或题干被改写的题目：其历史答案不再对应，作废并回到待采集
      const stale = new Set<string>();
      for (const [id, old] of prevById) {
        const cur = nextById.get(id);
        if (!cur || cur.text !== old.text) stale.add(id);
      }
      const before = db.answers.length;
      if (stale.size) db.answers = db.answers.filter((a) => !stale.has(a.qid));

      const prevCount = db.questions.length;
      db.questions = next;
      return {
        count: next.length,
        added: next.filter((q) => !prevById.has(q.id)).length,
        removed: prevCount - next.filter((q) => prevById.has(q.id)).length,
        removedAnswers: before - db.answers.length,
        staleQids: [...stale],
      };
    });
    return NextResponse.json({ ok: true, ...res });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "保存失败";
    if (e instanceof LockedError) return NextResponse.json({ ok: false, error: msg }, { status: 403 });
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}
