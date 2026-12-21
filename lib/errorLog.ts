import fs from "node:fs";
import path from "node:path";
import type { EngineErrorInfo } from "./types";

/**
 * 平台采集失败的详情只记录在后台（.data/engine-error.log + 服务端控制台），
 * 前端只展示「采集失败 + 失败平台 + 请联系服务商解决」，不暴露具体错误信息。
 */
export interface EngineErrorLogEntry {
  /** 记录时间（ISO） */
  at: string;
  runId: string;
  engineId: string;
  engineName?: string;
  model?: string;
  qid?: string;
  category: EngineErrorInfo["category"];
  label: string;
  message: string;
  /** 原始错误链 / 堆栈（如有） */
  detail?: string;
}

const DATA_DIR = path.join(process.cwd(), ".data");
const LOG_FILE = path.join(DATA_DIR, "engine-error.log");

export function engineErrorLogFile(): string {
  return LOG_FILE;
}

/** 追加写入后台错误日志（JSON Lines，每行一条），并输出到服务端控制台 */
export function logEngineErrors(entries: EngineErrorLogEntry[]): void {
  if (!entries.length) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(LOG_FILE, entries.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8");
  } catch (e) {
    console.error("[engine-error-log] 写入后台日志失败", e);
  }
  for (const e of entries) {
    console.error(
      `[diagnosis] 平台采集失败 run=${e.runId} engine=${e.engineId}${e.engineName ? `(${e.engineName})` : ""} model=${e.model ?? ""} qid=${e.qid ?? ""} label=${e.label} message=${e.message}`
    );
  }
}
