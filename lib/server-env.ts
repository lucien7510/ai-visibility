import fs from "node:fs";
import path from "node:path";

/**
 * 读取「项目根目录 .env / .env.local」中的配置（仅服务端使用）。
 *
 * 平台 API Key 只从项目 .env 文件与系统设置（.data/db.json）读取，不读取终端 / 系统环境变量：
 * 避免用户本机 shell 配置（如 ~/.zshrc）里其他项目遗留的同名 Key 被误当成已配置。
 * 文件改动后（mtime 变化）自动重新加载，无需重启服务。
 */

let cache: { sig: string; values: Record<string, string> } | null = null;

function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    } else {
      const hash = value.indexOf(" #");
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    out[m[1]] = value;
  }
  return out;
}

export function fileEnv(name: string): string {
  const root = process.cwd();
  const files = [".env", ".env.local"].map((f) => path.join(root, f));
  const parts: string[] = [];
  for (const f of files) {
    try {
      const st = fs.statSync(f);
      parts.push(`${f}:${st.mtimeMs}:${st.size}`);
    } catch {
      parts.push(`${f}:-`);
    }
  }
  const sig = parts.join("|");
  if (!cache || cache.sig !== sig) {
    const values: Record<string, string> = {};
    for (const f of files) {
      try {
        Object.assign(values, parseEnv(fs.readFileSync(f, "utf8")));
      } catch {
        /* 文件不存在或不可读 */
      }
    }
    cache = { sig, values };
  }
  return (cache.values[name] ?? "").trim();
}
