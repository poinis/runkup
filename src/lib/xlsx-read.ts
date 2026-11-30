import { unzipSync, strFromU8 } from "fflate";

// อ่าน .xlsx แบบเบา (ยกจาก RunOps xlsx.js): sharedStrings + inlineStr + วันที่ → dd/MM/yyyy
// คืนทุกชีต [{ name, rows: string[][] }]

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unesc = (s: string) =>
  s.replace(/&(#?\w+);/g, (m, e: string) => {
    if (ENT[e] != null) return ENT[e];
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return m;
  });
const textOf = (xml: string) => {
  let out = "";
  const re = /<t[^>]*>([\s\S]*?)<\/t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out += m[1];
  return unesc(out);
};

function dateStyles(xml: string | null): Set<number> {
  const set = new Set<number>();
  if (!xml) return set;
  const custom: Record<string, string> = {};
  let m: RegExpExecArray | null;
  const reFmt = /<numFmt[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g;
  while ((m = reFmt.exec(xml))) custom[m[1]] = unesc(m[2]);
  const isDate = (id: string) => {
    const n = Number(id);
    if ((n >= 14 && n <= 22) || (n >= 45 && n <= 47)) return true;
    const c = custom[id];
    return Boolean(c) && /[dmyh]/i.test(c.replace(/\[[^\]]*\]/g, "").replace(/"[^"]*"/g, ""));
  };
  const block = xml.match(/<cellXfs[\s\S]*?<\/cellXfs>/);
  if (block) {
    const re = /<xf[^>]*numFmtId="(\d+)"[^>]*\/?>/g;
    let i = 0;
    let x: RegExpExecArray | null;
    while ((x = re.exec(block[0]))) {
      if (isDate(x[1])) set.add(i);
      i++;
    }
  }
  return set;
}

const serialToDate = (n: number) => {
  const d = new Date(Math.round((n - 25569) * 86400 * 1000));
  if (Number.isNaN(d.getTime())) return String(n);
  const p = (v: number) => String(v).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
};
const colIndex = (ref: string) => {
  let n = 0;
  for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

function parseSheet(xml: string, strings: string[], dates: Set<number>): string[][] {
  const rows: string[][] = [];
  const reRow = /<row[^>]*>([\s\S]*?)<\/row>|<row[^>]*\/>/g;
  let rm: RegExpExecArray | null;
  while ((rm = reRow.exec(xml))) {
    const inner = rm[1] ?? "";
    const cells: string[] = [];
    const reC = /<c([^>]*)>([\s\S]*?)<\/c>|<c([^>]*)\/>/g;
    let cm: RegExpExecArray | null;
    while ((cm = reC.exec(inner))) {
      const attrs = cm[1] ?? cm[3] ?? "";
      const body = cm[2] ?? "";
      const ref = attrs.match(/r="([A-Z]+)\d+"/)?.[1];
      const type = attrs.match(/t="([^"]+)"/)?.[1];
      const style = attrs.match(/s="(\d+)"/)?.[1];
      let val = "";
      if (type === "inlineStr") val = textOf(body);
      else {
        const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v != null) {
          if (type === "s") val = strings[Number(v)] ?? "";
          else if (type === "e") val = "";
          else if (style != null && dates.has(Number(style)) && v !== "" && !Number.isNaN(Number(v))) val = serialToDate(Number(v));
          else val = unesc(v);
        }
      }
      const i = ref ? colIndex(ref) : cells.length;
      while (cells.length < i) cells.push("");
      cells[i] = String(val).trim();
    }
    rows.push(cells);
  }
  return rows;
}

export function readXlsx(buf: Uint8Array): { name: string; rows: string[][] }[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(buf, { filter: (f) => f.name.startsWith("xl/") });
  } catch {
    throw new Error("ไม่ใช่ไฟล์ .xlsx ที่ถูกต้อง");
  }
  const s = (name: string) => (files[name] ? strFromU8(files[name]) : null);
  const ssXml = s("xl/sharedStrings.xml");
  const strings: string[] = [];
  if (ssXml) {
    const re = /<si>([\s\S]*?)<\/si>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(ssXml))) strings.push(textOf(m[1]));
  }
  const dates = dateStyles(s("xl/styles.xml"));
  const wb = s("xl/workbook.xml") ?? "";
  const rels = s("xl/_rels/workbook.xml.rels") ?? "";
  const relMap: Record<string, string> = {};
  let m: RegExpExecArray | null;
  const reRel = /<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g;
  while ((m = reRel.exec(rels))) relMap[m[1]] = m[2].replace(/^\/?xl\//, "").replace(/^\//, "");
  const out: { name: string; rows: string[][] }[] = [];
  const reSheet = /<sheet[^>]*name="([^"]*)"[^>]*r:id="([^"]+)"[^>]*\/?>/g;
  while ((m = reSheet.exec(wb))) {
    const target = relMap[m[2]];
    const xml = target ? (s(`xl/${target}`) ?? s(target)) : null;
    if (xml) out.push({ name: unesc(m[1]), rows: parseSheet(xml, strings, dates) });
  }
  return out;
}
