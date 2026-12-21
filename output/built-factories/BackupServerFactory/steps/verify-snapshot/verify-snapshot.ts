export async function executeVerifySnapshot(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const snapshot = input.snapshot;
  const pointer = input["backup-pointer"];
  if (snapshot === undefined || snapshot === null) {
    throw Object.assign(new Error("Missing snapshot"), { code: "CORRUPT" });
  }
  if (pointer === undefined || pointer === null) {
    throw Object.assign(new Error("Missing backup-pointer"), { code: "POINTER_MISMATCH" });
  }

  const fail = (code: "CORRUPT" | "POINTER_MISMATCH"): never => {
    throw Object.assign(new Error(code), { code });
  };
  if (typeof snapshot !== "object" || Array.isArray(snapshot)) fail("CORRUPT");
  const s = snapshot as Record<string, unknown>;
  const version = s.formatVersion ?? s["format-version"] ?? s.version;
  if (version !== 1) fail("CORRUPT");
  const tables = s.tables;
  if (!Array.isArray(tables)) fail("CORRUPT");
  for (const item of tables) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) fail("CORRUPT");
    const table = item as Record<string, unknown>;
    const rows = table.rows;
    if (!Array.isArray(rows)) fail("CORRUPT");
    if (table.rowCount !== rows.length && table["row-count"] !== rows.length) fail("CORRUPT");
    const checksum = table.checksum;
    if (typeof checksum !== "string" || checksum.length === 0) fail("CORRUPT");
    const calculated = rows.reduce((acc: number, row: unknown) => {
      const text = JSON.stringify(row);
      for (let i = 0; i < text.length; i++) acc = (Math.imul(acc, 31) + text.charCodeAt(i)) | 0;
      return acc;
    }, 0) >>> 0;
    const expected = calculated.toString(16).padStart(8, "0");
    if (checksum !== expected) fail("CORRUPT");
  }
  if (typeof pointer !== "object" || Array.isArray(pointer)) fail("POINTER_MISMATCH");
  const p = pointer as Record<string, unknown>;
  const cadence = s.cadence ?? s["backup-cadence"];
  const sequence = s.sequence;
  const hash = s.hash;
  if (cadence !== (p.cadence ?? p["backup-cadence"]) || sequence !== p.sequence || hash !== p.hash) fail("POINTER_MISMATCH");
  return { "verified-snapshot": snapshot };
}