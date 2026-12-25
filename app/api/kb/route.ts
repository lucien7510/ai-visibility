import { NextResponse } from "next/server";
import { mutate } from "@/lib/db";
import { brandErrors, normalizeBrand, normalizeContacts, normalizeProducts } from "@/lib/kb";
import { guardRequest } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

/** 在线保存品牌知识库：可整体提交，也可只提交某一部分（brand / contacts / products） */
export async function POST(req: Request) {
  const bad = guardRequest(req);
  if (bad) return bad;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "无效的请求体" }, { status: 400 });
  }
  try {
    const res = await mutate((db) => {
      if (Array.isArray(body.products)) {
        // 允许为空（产品与服务可全部删除）
        db.products = normalizeProducts(body.products);
      }
      // 单个产品 / 服务新增或就地更新（按 id 匹配），不影响其他产品与服务
      if (body.product && typeof body.product === "object" && !Array.isArray(body.product)) {
        const p = normalizeProducts([body.product])[0];
        if (!p) throw new Error("产品/服务名称不能为空");
        const idx = db.products.findIndex((x) => x.id === p.id);
        if (idx >= 0) db.products[idx] = p;
        else db.products.push(p);
      }
      // 删除单个产品 / 服务
      if (typeof body.removeProductId === "string" && body.removeProductId) {
        db.products = db.products.filter((x) => x.id !== body.removeProductId);
      }
      if (body.brand && typeof body.brand === "object") {
        // 仅提交 assets 时（品牌宣传资料上传/改分类/删除），跳过品牌必填校验，
        // 允许在品牌基础信息尚未填完时先管理媒体资料。
        const onlyAssets = Object.keys(body.brand).length === 1 && "assets" in body.brand;
        const next = normalizeBrand({ ...db.brand, ...body.brand });
        if (!onlyAssets) {
          const errs = brandErrors(next);
          if (errs.length) throw new Error(errs.join("；"));
        }
        db.brand = next;
      }
      if (Array.isArray(body.contacts)) {
        db.contacts = normalizeContacts(body.contacts);
      }
      db.brand.updatedAt = new Date().toISOString();
      return {
        updatedAt: db.brand.updatedAt,
        counts: {
          contacts: db.contacts.length,
          products: db.products.length,
          specs: db.products.reduce((s, p) => s + p.specs.length, 0),
        },
      };
    });
    return NextResponse.json({ ok: true, ...res });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "保存失败" }, { status: 400 });
  }
}
