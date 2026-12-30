/** Reads the first sheet of an Excel file into rows with tabs between the cells, the way Excel itself copies them. */
import { strFromU8, unzipSync } from "fflate";

const plain = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");
const texts = (xml: string) => plain([...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));
const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const column = (ref: string) => [...ref.replace(/\d/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

export function readSheet(file: Uint8Array): string {
  // Only these parts are unpacked, and none that would be huge.
  const parts = unzipSync(file, { filter: (f) => /^xl\/(sharedStrings|styles|worksheets\/sheet\d+)\.xml$/.test(f.name) && f.originalSize < 30e6 });
  const xml = (name: string) => (parts[name] ? strFromU8(parts[name]) : "");
  const first = Object.keys(parts).filter((n) => n.includes("worksheets/")).sort((a, b) => parseInt(a.slice(19)) - parseInt(b.slice(19)))[0];
  if (!first) throw new Error("This file can't be read. Copy the rows in Excel and paste them here.");
  const shared = [...xml("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  // Excel keeps a date as a day number. Only its format says that it is a date.
  const styles = xml("xl/styles.xml");
  const own = new Map([...styles.matchAll(/<numFmt\s[^>]*>/g)].map((m) => [attr(m[0], "numFmtId"), plain(attr(m[0], "formatCode") ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")]));
  const isDate = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] ?? "").matchAll(/<xf\s[^>]*>/g)].map((m) => { const id = attr(m[0], "numFmtId"); return (Number(id) >= 14 && Number(id) <= 17) || Number(id) === 22 || /[dy]/i.test(own.get(id) ?? ""); });
  return [...xml(first).matchAll(/<row[\s>][\s\S]*?<\/row>/g)].map((row) => {
    const cells: string[] = [];
    for (const [, tag, body = ""] of row[0].matchAll(/<c(\s[^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const type = attr(tag, "t"), v = plain(/<v[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? ""), ref = attr(tag, "r");
      const day = !type && v && isDate[Number(attr(tag, "s") ?? 0)];
      cells[ref ? column(ref) : cells.length] = (type === "s" ? shared[Number(v)] ?? "" : type === "inlineStr" ? texts(body) : day ? new Date(Math.round((Number(v) - 25569) * 864e5)).toISOString().slice(0, 10) : v).replace(/\s+/g, " ").trim();
    }
    return Array.from(cells, (c) => c ?? "").join("\t").trimEnd();
  }).filter((r) => r.trim()).join("\n");
}
