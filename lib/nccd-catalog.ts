export const NCCD_GRADE_PAGES: Record<string, string> = {
  "1": "68",
  "2": "69",
  "3": "70",
  "4": "71",
  "5": "72",
  "6": "73",
  "7": "74",
  "8": "75",
  "9": "76",
  "10": "77",
  "11": "117",
  "12": "83",
};

export const NCCD_ORIGIN = "https://nccd.gov.jo";
const EXCLUDED_TYPES = /دليل\s*المعلم|حلول\s*(?:الأسئلة|الاسئلة|التمارين)|إجابات|اجابات|الإجابات|الاجابات|answers?|answer\s*key/i;
const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

type HtmlNode = {
  tag: string;
  attrs: Record<string, string>;
  children: Array<HtmlNode | string>;
  parent?: HtmlNode;
};

export type NccdBook = {
  subject: string;
  term: 1 | 2;
  type: "كتاب الطالب" | "كتاب التمارين";
  pdfUrl: string;
  title: string;
  source: string;
  sourceUrl: string;
  gradeId: string;
};

function decodeHtml(value: string): string {
  const named: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", arabiccomma: "،" };
  return value
    .replace(/&#x([\da-f]+);?/gi, (_match, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_match, decimal: string) => String.fromCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&([a-z]+);/gi, (match, name: string) => named[name.toLowerCase()] ?? match);
}

function parseHtml(html: string): HtmlNode {
  const root: HtmlNode = { tag: "root", attrs: {}, children: [] };
  const stack = [root];
  const tokens = html.match(/<!--[\s\S]*?-->|<![^>]*>|<[^>]+>|[^<]+/g) ?? [];

  for (const token of tokens) {
    if (token.startsWith("<!--") || token.startsWith("<!")) continue;
    if (token.startsWith("</")) {
      const closeTag = token.slice(2).match(/^\s*([\w:-]+)/)?.[1]?.toLowerCase();
      if (!closeTag) continue;
      for (let i = stack.length - 1; i > 0; i -= 1) {
        if (stack[i].tag === closeTag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    if (!token.startsWith("<")) {
      stack[stack.length - 1].children.push(decodeHtml(token));
      continue;
    }

    const tagMatch = token.match(/^<\s*([\w:-]+)([\s\S]*?)\/?\s*>$/);
    if (!tagMatch) continue;
    const tag = tagMatch[1].toLowerCase();
    const attrs: Record<string, string> = {};
    const attrText = tagMatch[2];
    const attrPattern = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrPattern.exec(attrText))) {
      attrs[attrMatch[1].toLowerCase()] = decodeHtml(attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? "");
    }
    const parent = stack[stack.length - 1];
    const node: HtmlNode = { tag, attrs, children: [], parent };
    parent.children.push(node);
    if (!VOID_TAGS.has(tag) && !/\/\s*>$/.test(token)) stack.push(node);
  }
  return root;
}

function textContent(node: HtmlNode): string {
  return node.children.map((child) => typeof child === "string" ? child : textContent(child)).join(" ").replace(/\s+/g, " ").trim();
}

function anchorsUnder(node: HtmlNode): HtmlNode[] {
  const found: HtmlNode[] = [];
  const visit = (current: HtmlNode) => {
    if (current.tag === "a") found.push(current);
    for (const child of current.children) if (typeof child !== "string") visit(child);
  };
  visit(node);
  return found;
}

function allowedPdfUrl(rawUrl: string, baseUrl: string): string | null {
  try {
    const url = new URL(rawUrl, baseUrl);
    if (url.protocol !== "https:" || url.hostname !== "nccd.gov.jo" || url.port || !/\.pdf$/i.test(url.pathname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

function getTerm(text: string): 1 | 2 | null {
  if (/الفصل\s*الدراسي\s*الأول|الفصل\s*الأول/.test(text)) return 1;
  if (/الفصل\s*الدراسي\s*الثاني|الفصل\s*الثاني/.test(text)) return 2;
  return null;
}

function getBookType(text: string): NccdBook["type"] | null {
  if (EXCLUDED_TYPES.test(text)) return null;
  if (/كتاب\s*التمارين|التمارين/.test(text)) return "كتاب التمارين";
  if (/كتاب\s*الطالب/.test(text)) return "كتاب الطالب";
  return null;
}

function getSubject(context: string): string {
  const subject = context
    .replace(/الفصل\s*الدراسي\s*(?:الأول|الثاني)|الفصل\s*(?:الأول|الثاني)/g, " ")
    .replace(/كتاب\s*(?:الطالب|التمارين)|دليل\s*المعلم|تمارين/g, " ")
    .replace(/الصف\s*(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادي\s*عشر|الثاني\s*عشر|\d+)/g, " ")
    .replace(/(?:الفصل|الدراسي|المادة|تحميل|pdf)/gi, " ")
    .replace(/[|•·:؛،,\-–—_()[\]{}]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return subject.slice(0, 80) || "مادة دراسية";
}

/** Parse official NCCD grade detail HTML, keeping only student books and workbooks. */
export function parseNccdCatalog(html: string, gradeId: string, baseUrl = `${NCCD_ORIGIN}/ar/pages/TextBooksGrade/${gradeId}`): NccdBook[] {
  if (!Object.values(NCCD_GRADE_PAGES).includes(gradeId)) return [];
  const root = parseHtml(html);
  const records: NccdBook[] = [];
  const seen = new Set<string>();

  for (const anchor of anchorsUnder(root)) {
    const rawHref = anchor.attrs.href;
    if (!rawHref) continue;
    const pdfUrl = allowedPdfUrl(rawHref, baseUrl);
    if (!pdfUrl || seen.has(pdfUrl)) continue;

    let contextNode = anchor;
    let context = textContent(contextNode);
    while (contextNode.parent && !(getTerm(context) && getBookType(context))) {
      contextNode = contextNode.parent;
      context = textContent(contextNode);
    }
    const term = getTerm(context);
    const type = getBookType(context);
    if (!term || !type) continue;

    const subject = getSubject(context);
    const gradeLabel = gradeId === "117" ? "الصف الحادي عشر الأكاديمي" : gradeId === "83" ? "الصف الثاني عشر الأكاديمي" : `الصف ${gradeId}`;
    const title = `${type} - ${subject} - ${gradeLabel} - الفصل الدراسي ${term === 1 ? "الأول" : "الثاني"}`;
    records.push({ subject, term, type, pdfUrl, title, source: "المركز الوطني لتطوير المناهج - الأردن", sourceUrl: pdfUrl, gradeId });
    seen.add(pdfUrl);
  }
  return records;
}

