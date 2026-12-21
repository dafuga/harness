export async function executeReportSummary(input: Record<string, unknown>, deps: { backup: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const snapshot = input["verified-snapshot"];
  const eligibility = input["restore-eligibility"];

  if (snapshot === undefined || snapshot === null || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw Object.assign(new Error("Missing or invalid verified-snapshot"), { code: "CORRUPT" });
  }
  if (eligibility === undefined || eligibility === null || typeof eligibility !== "object" || Array.isArray(eligibility)) {
    throw Object.assign(new Error("Missing or invalid restore-eligibility"), { code: "CORRUPT" });
  }

  const verified = snapshot as Record<string, unknown>;
  const eligible = eligibility as Record<string, unknown>;
  if (verified.formatVersion !== 1 || typeof verified.cadence !== "string" || typeof verified.sequence !== "number" || typeof verified.hash !== "string" || !Array.isArray(verified.tables)) {
    throw Object.assign(new Error("Corrupt verified snapshot"), { code: "CORRUPT" });
  }
  if (eligible.eligible !== true) {
    throw Object.assign(new Error("Restore is not eligible"), { code: "POINTER_MISMATCH" });
  }

  const tables = verified.tables.map((table: unknown) => {
    if (table === null || typeof table !== "object" || Array.isArray(table)) {
      throw Object.assign(new Error("Corrupt table entry"), { code: "CORRUPT" });
    }
    const entry = table as Record<string, unknown>;
    if (typeof entry.name !== "string" || typeof entry.rowCount !== "number" || !Number.isFinite(entry.rowCount) || entry.rowCount < 0) {
      throw Object.assign(new Error("Corrupt table entry"), { code: "CORRUPT" });
    }
    return { name: entry.name, rowCount: entry.rowCount };
  });

  return {
    "verified-summary": {
      cadence: verified.cadence,
      sequence: verified.sequence,
      hash: verified.hash,
      tables,
      takenAt: verified.takenAt
    }
  };
}