import { NextResponse } from "next/server";
import { mutate } from "@/lib/db";
import { guardRequest } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

/** 清空采集结果，保留品牌知识库与问题集基线（输入资产不动） */
export async function POST(req: Request) {
  // 不带请求体：只做同源校验（防跨站页面触发清空）
  const bad = guardRequest(req, { requireJson: false });
  if (bad) return bad;
  await mutate((d) => {
    d.runs = [];
    d.answers = [];
    d.sources = [];
  });
  return NextResponse.json({ ok: true });
}
