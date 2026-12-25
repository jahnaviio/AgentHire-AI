const STOP = new Set("a an the and or but if then of to in on at by for with from as is are was were be been being it its this that these those i you we they he she them our your their my me do does did have has had not no yes so than too very can could should would will just about into over under also more most such some any each other which who whom what when where why how there here up out".split(" "));

/** Very small stemmer: enough to match "caching"/"cache", "partitions"/"partitioning". */
export function stem(w: string): string {
  let s = w.toLowerCase();
  if (s.length > 5) s = s.replace(/(ations|ation|ings|ing|ments|ment|ness|ities|ity|ives|ive|ers|er|ed|es|ly)$/, "");
  else if (s.length > 3) s = s.replace(/(s)$/, "");
  return s.replace(/(e|y)$/, "");
}

export function tokens(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").split(" ").filter((w) => w.length > 2 && !STOP.has(w)).map(stem);
}

export const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
export const normalizeText = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
export const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
export const uid = () => Math.random().toString(36).slice(2, 10);

/** Same or nearly-same question asked before? (guards against exact and paraphrased duplicates) */
export function isDuplicate(candidate: string, previous: string[]): boolean {
  const c = normalizeText(candidate);
  if (!c) return true;
  const cWords = new Set(c.split(" "));
  const cTokens = new Set(tokens(candidate));
  return previous.some((p) => {
    const n = normalizeText(p);
    if (!n) return false;
    if (n === c) return true;
    const pWords = new Set(n.split(" "));
    const wordInter = [...cWords].filter((x) => pWords.has(x)).length;
    if (wordInter / Math.max(cWords.size, pWords.size) > 0.85) return true;
    // Content-token Jaccard catches paraphrases that only differ in filler/stop words
    const pTokens = new Set(tokens(p));
    if (cTokens.size >= 3 && pTokens.size >= 3) {
      const tokInter = [...cTokens].filter((x) => pTokens.has(x)).length;
      const tokUnion = new Set([...cTokens, ...pTokens]).size;
      if (tokUnion > 0 && tokInter / tokUnion >= 0.72) return true;
    }
    return false;
  });
}
