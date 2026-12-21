import { NextResponse } from "next/server";
import { mutate } from "@/lib/db";

export const dynamic = "force-dynamic";

/** 清空采集结果，保留品牌知识库与问题集基线（输入资产不动） */
export async function POST() {
  await mutate((d) => {
    d.runs = [];
    d.answers = [];
    d.sources = [];
  });
  return NextResponse.json({ ok: true });
}
