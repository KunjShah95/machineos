/** One report, downloadable as Excel or CSV. The PDF is drawn in pdf.ts. */
import { strToU8, zipSync } from "fflate";

type Kind = "text" | "money" | "count";
/** Money is in paise. `w` is a relative column width. */
export type Report = {
  title: string; company: string; about: string; file: string;
  parts: { name: string; cols: { label: string; kind: Kind; w: number }[]; rows: (string | number)[][] }[];
};
const rupee = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const cellText = (v: string | number, kind: Kind) => (kind === "money" && typeof v === "number" ? rupee.format(v / 100) : String(v));

/** A cell starting with = + - or @ would run as a formula in Excel. */
export const csvCell = (v: unknown) => { const s = String(v ?? ""); return `"${(typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };
export const csv = (rows: unknown[][]) => Buffer.from(`\ufeff${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}`);
const value = (v: string | number, kind: Kind) => (kind === "money" && typeof v === "number" ? v / 100 : v);

export const reportCsv = (r: Report) => csv(r.parts.flatMap((p, i) => [...(i ? [[]] : []), [p.name], p.cols.map((c) => c.label), ...p.rows.map((row) => row.map((v, n) => value(v, p.cols[n].kind)))]));

// XML can't hold control characters.
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const column = (n: number): string => (n < 26 ? "" : column(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));

/** Text is stored as text, so nothing a customer typed can run as a formula. */
export function reportXlsx(r: Report) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packed = "http://schemas.openxmlformats.org/package/2006", types = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const sheet = (p: Report["parts"][number]) => {
    const row = (cells: (string | number)[], n: number, bold: boolean) => `<row r="${n}">${cells.map((v, i) => {
      const kind = p.cols[i].kind, at = `r="${column(i)}${n}"`;
      return typeof v === "number" ? `<c ${at} s="${kind === "money" ? 2 : 3}"><v>${value(v, kind)}</v></c>` : `<c ${at} s="${bold ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    }).join("")}</row>`;
    const widths = p.cols.map((c, i) => Math.min(50, Math.max(10, c.label.length + 3, ...p.rows.map((x) => cellText(x[i], c.kind).length + 2))));
    return `${head}<worksheet ${main}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${row(p.cols.map((c) => c.label), 1, true)}${p.rows.map((x, i) => row(x, i + 2, false)).join("")}</sheetData></worksheet>`;
  };
  const files: Record<string, string> = {
    "[Content_Types].xml": `${head}<Types xmlns="${packed}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${types}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${types}.styles+xml"/>${r.parts.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${types}.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="${packed}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${head}<workbook ${main} xmlns:r="${office}"><sheets>${r.parts.map((p, i) => `<sheet name="${xml(p.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${head}<Relationships xmlns="${packed}/relationships">${r.parts.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${office}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${r.parts.length + 1}" Type="${office}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${head}<styleSheet ${main}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf fontId="0" xfId="0"/><xf fontId="1" xfId="0" applyFont="1"/><xf fontId="0" numFmtId="4" xfId="0" applyNumberFormat="1"/><xf fontId="0" numFmtId="1" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  r.parts.forEach((p, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheet(p); });
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));
}
