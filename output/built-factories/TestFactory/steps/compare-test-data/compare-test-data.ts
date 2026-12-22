export async function executeCompareTestData(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const tc = input && typeof input === "object" ? (input as Record<string, unknown>).testDataCase : undefined;
  if (!tc || typeof tc !== "object") {
    const err = new Error("testDataCase is required") as Error & { code: string };
    err.code = "INVALID_INPUT";
    throw err;
  }
  const caseObj = tc as Record<string, unknown>;
  const id = caseObj.id;
  const recordRaw = caseObj.record;
  const record = recordRaw && typeof recordRaw === "object" ? (recordRaw as Record<string, unknown>) : null;
  const inferred = record ? (record.inferred ?? []) : [];
  const crop = record && record.crop && typeof record.crop === "object" ? (record.crop as Record<string, unknown>) : null;
  if (!record || !crop || crop.sha256 !== caseObj.cropSha256 || record.partSha256 !== caseObj.partSha256) {
    return { testDataVerdict: { id, status: "failed", error: "test data differs: no current record", differences: [], inferred } };
  }
  const shownRaw = caseObj.shown;
  const shown = shownRaw && typeof shownRaw === "object" ? (shownRaw as Record<string, unknown>) : null;
  const recordShowsRaw = record.shows;
  const recordShows = recordShowsRaw && typeof recordShowsRaw === "object" ? (recordShowsRaw as Record<string, unknown>) : null;
  const fields = ["texts", "pictures", "icons", "counts", "values", "states"] as const;
  const readable = (obj: Record<string, unknown> | null): boolean => !!obj && fields.every((f) => Array.isArray(obj[f]));
  if (!readable(shown) || !readable(recordShows)) {
    return { testDataVerdict: { id, status: "failed", error: "test data differs: the drawn part could not be read", differences: [], inferred } };
  }
  const toBag = (field: string, arr: unknown[]): string[] => {
    if (field === "texts") {
      const joined = arr.map((v) => (v == null ? "" : String(v))).join(" ");
      return joined.split(/[\s·•|]+/).filter((p) => p.length > 0);
    }
    if (field === "counts") {
      return arr.map((v) => {
        if (v && typeof v === "object") { const o = v as Record<string, unknown>; return `${o.name ?? ""}: ${o.count ?? ""}`; }
        return v == null ? "" : String(v);
      });
    }
    if (field === "states") {
      return arr.map((v) => {
        if (v && typeof v === "object") { const o = v as Record<string, unknown>; return `${o.name ?? ""}: ${o.on ?? ""}`; }
        return v == null ? "" : String(v);
      });
    }
    return arr.map((v) => (v == null ? "" : String(v)));
  };
  const diffBag = (a: string[], b: string[]): string[] => {
    const counts = new Map<string, number>();
    for (const x of b) counts.set(x, (counts.get(x) ?? 0) + 1);
    const out: string[] = [];
    for (const x of a) { const c = counts.get(x) ?? 0; if (c > 0) counts.set(x, c - 1); else out.push(x); }
    return out;
  };
  const differences: { field: string; missing: string[]; extra: string[] }[] = [];
  for (const field of fields) {
    const recordBag = toBag(field, recordShows![field] as unknown[]);
    const shownBag = toBag(field, shown![field] as unknown[]);
    const missing = diffBag(recordBag, shownBag);
    const extra = diffBag(shownBag, recordBag);
    if (missing.length > 0 || extra.length > 0) differences.push({ field, missing, extra });
  }
  if (differences.length === 0) return { testDataVerdict: { id, status: "same", error: null, differences: [], inferred } };
  return { testDataVerdict: { id, status: "failed", error: "test data differs: " + differences.map((d) => d.field).join(", "), differences, inferred } };
}
