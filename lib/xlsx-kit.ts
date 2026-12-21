import * as XLSX from "xlsx-js-style";

// ───────────────────────── 通用样式与工具 ─────────────────────────

export type Sheet = XLSX.WorkSheet;
export type St = Record<string, unknown>;

const FONT = "微软雅黑";
const BORDER = {
  top: { style: "thin", color: { rgb: "D6DFEC" } },
  bottom: { style: "thin", color: { rgb: "D6DFEC" } },
  left: { style: "thin", color: { rgb: "D6DFEC" } },
  right: { style: "thin", color: { rgb: "D6DFEC" } },
};

export const ST = {
  title: {
    font: { name: FONT, sz: 16, bold: true, color: { rgb: "0F2A5C" } },
    alignment: { vertical: "center", horizontal: "left" },
  } as St,
  sub: {
    font: { name: FONT, sz: 10, color: { rgb: "7B8794" } },
    alignment: { vertical: "center", horizontal: "left" },
  } as St,
  banner: {
    font: { name: FONT, sz: 13, bold: true, color: { rgb: "FFFFFF" } },
    fill: { patternType: "solid", fgColor: { rgb: "1F4FD8" } },
    alignment: { vertical: "center", horizontal: "left" },
  } as St,
  head: {
    font: { name: FONT, sz: 11, bold: true, color: { rgb: "FFFFFF" } },
    fill: { patternType: "solid", fgColor: { rgb: "1F4FD8" } },
    alignment: { vertical: "center", horizontal: "left", wrapText: true },
    border: BORDER,
  } as St,
  cell: {
    font: { name: FONT, sz: 10.5, color: { rgb: "1E293B" } },
    alignment: { vertical: "center", horizontal: "left", wrapText: true },
    border: BORDER,
  } as St,
  cellAlt: {
    font: { name: FONT, sz: 10.5, color: { rgb: "1E293B" } },
    fill: { patternType: "solid", fgColor: { rgb: "F5F8FD" } },
    alignment: { vertical: "center", horizontal: "left", wrapText: true },
    border: BORDER,
  } as St,
  cellMuted: {
    font: { name: FONT, sz: 10.5, color: { rgb: "9AA6B5" }, italic: true },
    alignment: { vertical: "center", horizontal: "left", wrapText: true },
    border: BORDER,
  } as St,
  cellRequired: {
    font: { name: FONT, sz: 10.5, bold: true, color: { rgb: "B42318" } },
    alignment: { vertical: "center", horizontal: "center", wrapText: true },
    border: BORDER,
  } as St,
  example: {
    font: { name: FONT, sz: 10.5, color: { rgb: "8A5600" }, italic: true },
    fill: { patternType: "solid", fgColor: { rgb: "FFF8E6" } },
    alignment: { vertical: "center", horizontal: "left", wrapText: true },
    border: BORDER,
  } as St,
  guideTitle: {
    font: { name: FONT, sz: 15, bold: true, color: { rgb: "0F2A5C" } },
    alignment: { vertical: "center", horizontal: "left" },
  } as St,
  guideSection: {
    font: { name: FONT, sz: 11.5, bold: true, color: { rgb: "1F4FD8" } },
    alignment: { vertical: "center", horizontal: "left" },
  } as St,
  guideCell: {
    font: { name: FONT, sz: 10.5, color: { rgb: "1E293B" } },
    alignment: { vertical: "top", horizontal: "left", wrapText: true },
    border: BORDER,
  } as St,
  guideCellAlt: {
    font: { name: FONT, sz: 10.5, color: { rgb: "1E293B" } },
    fill: { patternType: "solid", fgColor: { rgb: "F5F8FD" } },
    alignment: { vertical: "top", horizontal: "left", wrapText: true },
    border: BORDER,
  } as St,
} satisfies Record<string, St>;

export function setCellStyle(ws: Sheet, r: number, c: number, style: St) {
  const addr = XLSX.utils.encode_cell({ r, c });
  const cell = ws[addr] as (XLSX.CellObject & { s?: St }) | undefined;
  if (cell) cell.s = style;
}

/** 视觉宽度估算：中文 / 全角按 2 计 */
export function textWidth(v: unknown): number {
  const str = String(v ?? "");
  return [...str].reduce((n, ch) => n + (/[\u2E80-\u9FFF\uFF00-\uFFEF]/.test(ch) ? 2 : 1), 0);
}

export function autoRowHeight(texts: unknown[], widths: number[]): number {
  let lines = 1;
  texts.forEach((t, i) => {
    const w = Math.max((widths[i] ?? 12) - 2, 6);
    const parts = String(t ?? "").split("\n");
    const n = parts.reduce((s, part) => s + Math.max(1, Math.ceil(textWidth(part) / w)), 0);
    lines = Math.max(lines, n);
  });
  return Math.min(96, Math.max(22, lines * 15 + 7));
}

export function width(rows: unknown[][], min = 10, max = 60): { wch: number }[] {
  const cols = Math.max(...rows.map((r) => r.length), 1);
  const out: { wch: number }[] = [];
  for (let c = 0; c < cols; c++) {
    let n = min;
    for (const r of rows) n = Math.max(n, textWidth(r[c]) + 2);
    out.push({ wch: Math.min(max, n) });
  }
  return out;
}

/** 带标题 / 副标题 / 蓝色表头的完整内容工作表（内容导出用） */
export function contentSheet(opts: {
  title: string;
  subtitle: string;
  header: string[];
  rows: unknown[][];
  widths: number[];
  centerCols?: number[];
}): Sheet {
  const { title, subtitle, header, rows, widths, centerCols = [] } = opts;
  const aoa: unknown[][] = [[title], [subtitle], header, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = widths.map((wch) => ({ wch }));
  ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(header.length - 1, 0) } }];
  ws["!rows"] = [
    { hpt: 30 },
    { hpt: 20 },
    { hpt: 26 },
    ...rows.map((r) => ({ hpt: autoRowHeight(r, widths) })),
  ];
  if (rows.length) {
    ws["!autofilter"] = {
      ref: XLSX.utils.encode_range({
        s: { r: 2, c: 0 },
        e: { r: 2 + rows.length, c: header.length - 1 },
      }),
    };
  }
  setCellStyle(ws, 0, 0, ST.title);
  setCellStyle(ws, 1, 0, ST.sub);
  header.forEach((_, c) => setCellStyle(ws, 2, c, ST.head));
  rows.forEach((r, ri) => {
    for (let c = 0; c < header.length; c++) {
      const raw = r[c];
      const empty = raw === "" || raw === undefined || raw === null;
      let st: St;
      if (centerCols.includes(c)) st = ST.cell;
      else if (empty) st = ST.cellMuted;
      else st = ri % 2 === 1 ? ST.cellAlt : ST.cell;
      setCellStyle(ws, 3 + ri, c, st);
    }
  });
  return ws;
}

/** 模板工作表：第 1 行表头 + 示例行（浅黄底），不含线上数据 */
export function templateSheet(header: string[], exampleRows: string[][], widths: number[]): Sheet {
  const rows = exampleRows.map((r) => header.map((_, i) => r[i] ?? ""));
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws["!cols"] = widths.map((wch) => ({ wch }));
  ws["!rows"] = [{ hpt: 28 }, ...rows.map((r) => ({ hpt: autoRowHeight(r, widths) }))];
  header.forEach((_, c) => setCellStyle(ws, 0, c, ST.head));
  rows.forEach((r, ri) => {
    for (let c = 0; c < header.length; c++) setCellStyle(ws, 1 + ri, c, ST.example);
  });
  return ws;
}

export function guideSheet(rows: unknown[][]): Sheet {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const widths = [22, 100, 12];
  ws["!cols"] = widths.map((wch) => ({ wch }));
  ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 2 } }];
  ws["!rows"] = rows.map((r, i) => {
    if (i === 0) return { hpt: 30 };
    if (!r.length) return { hpt: 8 };
    const txt = String(r[1] ?? r[0] ?? "");
    if (/^[一二三四五六七八九十]+、/.test(txt)) return { hpt: 24 };
    return { hpt: autoRowHeight([r[0], r[1], r[2]], widths) };
  });
  rows.forEach((r, ri) => {
    if (!r.length) return;
    const first = String(r[0] ?? "");
    if (ri === 0) {
      setCellStyle(ws, ri, 0, ST.guideTitle);
      return;
    }
    const section = /^[一二三四五六七八九十]+、/.test(first);
    const isTableHead = ri > 0 && first === "工作表";
    if (section) {
      setCellStyle(ws, ri, 0, ST.guideSection);
      return;
    }
    for (let c = 0; c < 3; c++) {
      if (isTableHead) setCellStyle(ws, ri, c, ST.head);
      else setCellStyle(ws, ri, c, ri % 2 === 0 ? ST.guideCellAlt : ST.guideCell);
    }
  });
  return ws;
}

/** 北京时间导出时间文本 */
export function nowCST(): string {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}


/** 写出 xlsx Buffer */
export function bufferOf(wb: XLSX.WorkBook): Buffer {
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
