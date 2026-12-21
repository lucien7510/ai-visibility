import type { ReactNode } from "react";

export interface RichCitation {
  url: string;
  title: string;
  domain: string;
}

function inlineNodes(text: string, citations: RichCitation[] | undefined, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\)|\[ref_(\d+)\])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) {
      const inner = tok.slice(2, -2);
      out.push(
        <strong key={`${keyBase}-b-${idx++}`} className="font-semibold text-[#0F172A]">
          {inlineNodes(inner, citations, `${keyBase}-b${idx}`)}
        </strong>
      );
    } else if (tok.startsWith("`")) {
      out.push(
        <code key={`${keyBase}-c-${idx++}`} className="px-1 py-0.5 rounded bg-[#EEF2F7] text-[11.5px] text-[#334155]">
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith("[ref_")) {
      const n = Number(tok.match(/\d+/)?.[0] ?? 0);
      const c = n > 0 ? citations?.[n - 1] : undefined;
      if (c) {
        out.push(
          <a
            key={`${keyBase}-r-${idx++}`}
            href={c.url}
            target="_blank"
            rel="noreferrer"
            title={c.title || c.domain}
            className="mx-0.5 inline-flex items-center justify-center min-w-[17px] h-[17px] px-1 rounded bg-[#E8EEFB] text-[#2F5BCC] text-[10px] font-medium align-[super] leading-none hover:bg-[#D6E2FB]"
          >
            {n}
          </a>
        );
      } else {
        out.push(tok);
      }
    } else {
      const mm = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (mm) {
        out.push(
          <a
            key={`${keyBase}-a-${idx++}`}
            href={mm[2]}
            target="_blank"
            rel="noreferrer"
            className="text-[#2F5BCC] hover:underline"
          >
            {inlineNodes(mm[1], citations, `${keyBase}-a${idx}`)}
          </a>
        );
      } else {
        out.push(tok);
      }
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * 轻量 Markdown 渲染：把平台回答原文按标题 / 表格 / 列表 / 引用 / 代码块 / 加粗 / 链接渲染，
 * 并把正文里的 [ref_n] 引用标记映射为真实信源链接（不补造任何内容，未标明引用的段落不会凭空加来源）。
 */
export default function RichText({
  text,
  citations = [],
  className = "",
}: {
  text: string;
  citations?: RichCitation[];
  className?: string;
}) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let k = 0;
  const inline = (s: string, kb: string) => inlineNodes(s, citations, kb);

  const splitRow = (s: string) =>
    s
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // 代码块
    if (/^```/.test(line.trim())) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        code.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre key={k++} className="my-3 rounded-lg bg-[#EEF2F7] p-3 overflow-x-auto text-[12px] leading-relaxed">
          <code>{code.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // 标题
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const lvl = h[1].length;
      const cls =
        lvl <= 1
          ? "text-[18px] font-semibold mt-5 mb-2.5"
          : lvl === 2
            ? "text-[15.5px] font-semibold mt-5 mb-2"
            : lvl === 3
              ? "text-[14px] font-semibold mt-4 mb-1.5"
              : "text-[13px] font-semibold mt-3 mb-1.5";
      blocks.push(
        <div key={k++} className={`${cls} text-ink leading-snug`}>
          {inline(h[2], `h${k}`)}
        </div>
      );
      i++;
      continue;
    }

    // 分割线
    if (/^\s*(?:---+|\*\*\*+)\s*$/.test(line)) {
      blocks.push(<hr key={k++} className="my-4 border-line" />);
      i++;
      continue;
    }

    // 表格
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      lines[i + 1].includes("-") &&
      /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])
    ) {
      const head = splitRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={k++} className="my-3 overflow-x-auto rounded-lg border border-[#E3E8F0]">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-[#EEF2F7]">
                {head.map((c, j) => (
                  <th
                    key={j}
                    className="px-3 py-2 text-left font-medium text-ink border-b border-[#E3E8F0] whitespace-nowrap"
                  >
                    {inline(c, `th${j}-${k}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-[#EEF2F7] last:border-0">
                  {r.map((cell, j) => (
                    <td key={j} className="px-3 py-1.5 align-top text-[#334155] leading-relaxed">
                      {inline(cell, `td${ri}-${j}-${k}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // 列表
    const listMatch = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (listMatch) {
      const ordered = /^\d/.test(listMatch[2]);
      const items: string[] = [];
      while (i < lines.length) {
        const l = lines[i];
        const mm = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (mm && /^\d/.test(mm[2]) === ordered) {
          items.push(mm[3]);
          i++;
        } else if (l.trim() && /^\s{2,}/.test(l) && items.length && !/^(\s*)([-*+]|\d+[.)])\s+/.test(l)) {
          items[items.length - 1] += " " + l.trim();
          i++;
        } else {
          break;
        }
      }
      blocks.push(
        <ul
          key={k++}
          className={`my-2.5 pl-5 space-y-1 text-[13px] leading-[1.8] text-[#1E293B] ${
            ordered ? "list-decimal" : "list-disc"
          }`}
        >
          {items.map((it, j) => (
            <li key={j} className="pl-0.5 marker:text-[#94A3B8]">
              {inline(it, `li${j}-${k}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // 引用块
    if (/^\s*>\s?/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        q.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote key={k++} className="my-3 border-l-2 border-[#CBD5E1] pl-3 text-[12.5px] text-[#475569] leading-relaxed">
          {q.map((x, j) => (
            <div key={j}>{inline(x, `bq${j}-${k}`)}</div>
          ))}
        </blockquote>
      );
      continue;
    }

    // 段落：收集连续非空文本行，遇到新块起始停止
    const para: string[] = [];
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) break;
      if (
        /^(#{1,6})\s+/.test(l) ||
        /^```/.test(l.trim()) ||
        /^\s*>\s?/.test(l) ||
        /^\s*([-*+]|\d+[.)])\s+/.test(l) ||
        (l.includes("|") && i + 1 < lines.length && lines[i + 1].includes("-") && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1]))
      ) {
        break;
      }
      para.push(l.trim());
      i++;
    }
    if (para.length) {
      blocks.push(
        <p key={k++} className="my-2 text-[13px] leading-[1.85] text-[#1E293B] break-words">
          {para.map((p, j) => (
            <span key={j}>
              {j > 0 ? <br /> : null}
              {inline(p, `p${j}-${k}`)}
            </span>
          ))}
        </p>
      );
    }
  }

  return <div className={className}>{blocks}</div>;
}
