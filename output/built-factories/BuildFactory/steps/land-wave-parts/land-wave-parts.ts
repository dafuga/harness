const DECLARED_ERRORS: string[] = ["INVALID_REQUEST", "ITEM_NOT_FOUND", "CAP_EXCEEDED", "MODULE_UNIT_TESTS_FAILED", "TEST_FACTORY_FAILED"];

function makeError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asList(value: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(value)) {
    const out: Record<string, unknown>[] = [];
    for (const item of value) {
      const rec = asRecord(item);
      if (!rec) {
        return null;
      }
      out.push(rec);
    }
    return out;
  }
  const rec = asRecord(value);
  return rec ? [rec] : null;
}

function lower(value: unknown): string {
  return typeof value === "string" ? value.toLowerCase() : "";
}

export async function executeLandWaveParts(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!asRecord(input)) {
    throw makeError("INVALID_REQUEST", "missing input");
  }
  const reviews = asList(input["part-review"]);
  const generateds = asList(input["generated-part"]);
  const tests = asList(input["module-unit-test-result"]);
  if (!reviews || reviews.length === 0) {
    throw makeError("INVALID_REQUEST", "missing part-review");
  }
  if (!generateds || generateds.length === 0) {
    throw makeError("INVALID_REQUEST", "missing generated-part");
  }
  if (!tests || tests.length === 0) {
    throw makeError("INVALID_REQUEST", "missing module-unit-test-result");
  }
  if (reviews.length > 100 || generateds.length > 100 || tests.length > 100) {
    throw makeError("CAP_EXCEEDED", "too many wave parts");
  }
  for (const t of tests) {
    const s = lower(t["status"]);
    if (t["passed"] === false || t["ok"] === false || s === "failed" || s === "failure" || s === "error" || s === "rejected") {
      throw makeError("MODULE_UNIT_TESTS_FAILED", "module unit tests failed");
    }
    if (s.length > 0 && s !== "passed" && s !== "success" && s !== "ok" && s !== "approved" && t["passed"] !== true && t["ok"] !== true) {
      throw makeError("MODULE_UNIT_TESTS_FAILED", "module unit tests failed");
    }
    if (t["passed"] !== true && t["ok"] !== true && s.length === 0) {
      throw makeError("MODULE_UNIT_TESTS_FAILED", "module unit tests failed");
    }
  }
  for (const r of reviews) {
    const st = lower(r["status"]);
    const vd = lower(r["verdict"]);
    if (r["passed"] === false || r["ok"] === false || st === "rejected" || st === "failed" || st === "error" || vd === "rejected" || vd === "failed" || vd === "error") {
      throw makeError("TEST_FACTORY_FAILED", "part review failed");
    }
    if (st.length > 0 && st !== "approved" && st !== "passed" && st !== "success" && r["passed"] !== true) {
      throw makeError("TEST_FACTORY_FAILED", "part review failed");
    }
    if (vd.length > 0 && vd !== "approved" && vd !== "passed" && vd !== "success" && r["passed"] !== true) {
      throw makeError("TEST_FACTORY_FAILED", "part review failed");
    }
    if (Array.isArray(r["findings"])) {
      for (const f of r["findings"] as unknown[]) {
        const fr = asRecord(f);
        if (fr && (fr["blocking"] === true || lower(fr["severity"]) === "blocking" || lower(fr["severity"]) === "error" || lower(fr["severity"]) === "critical")) {
          throw makeError("TEST_FACTORY_FAILED", "part review has blocking findings");
        }
      }
    }
  }
  const paths: string[] = [];
  for (const g of generateds) {
    const part = asString(g["part"]);
    const path = asString(g["path"]);
    if (!part) {
      throw makeError("ITEM_NOT_FOUND", "missing part in generated-part");
    }
    if (!path) {
      throw makeError("ITEM_NOT_FOUND", "missing path in generated-part");
    }
    if (typeof g["content"] !== "string" || (g["content"] as string).length === 0) {
      throw makeError("INVALID_REQUEST", "missing content in generated-part");
    }
    const gs = lower(g["status"]);
    if (gs === "failed" || gs === "failure" || gs === "error" || gs === "rejected") {
      throw makeError("INVALID_REQUEST", "generated-part failed");
    }
    if (paths.indexOf(path) === -1) {
      paths.push(path);
    }
  }
  if (paths.length === 0) {
    throw makeError("ITEM_NOT_FOUND", "no wave part paths");
  }
  if (reviews.length === 1 && generateds.length === 1) {
    const rp = asString(reviews[0]["part"]);
    const gp = asString(generateds[0]["part"]);
    if (rp && gp && rp !== gp) {
      throw makeError("INVALID_REQUEST", "part mismatch");
    }
    const rc = asString(reviews[0]["contractId"]);
    const gc = asString(generateds[0]["contractId"]);
    if (rc && gc && rc !== gc) {
      throw makeError("INVALID_REQUEST", "contract mismatch");
    }
    const tc = asString(tests[0]["contractId"]);
    if (tc && gc && tc !== gc) {
      throw makeError("INVALID_REQUEST", "contract mismatch");
    }
    const tp = asString(tests[0]["part"]);
    if (tp && gp && tp !== gp) {
      throw makeError("INVALID_REQUEST", "part mismatch");
    }
  }
  const first = generateds[0];
  const part = asString(first["part"]) || "";
  const contractId = asString(first["contractId"]) || asString(reviews[0]["contractId"]) || "";
  const waveId = asString(first["waveId"]) || (contractId.indexOf(":") > 0 ? contractId.split(":")[0] : "");
  const message = contractId ? "Land reviewed wave parts for " + contractId : "Land reviewed wave parts for " + part;
  if (!deps || typeof deps.git !== "function") {
    throw makeError("INVALID_REQUEST", "missing git adapter");
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.git("commit-wave-parts", { paths: paths, message: message });
  } catch (e) {
    const cv: unknown = (e as { code?: unknown }) ? (e as { code?: unknown }).code : undefined;
    if (typeof cv === "string" && DECLARED_ERRORS.indexOf(cv) !== -1) {
      throw e;
    }
    throw makeError("TEST_FACTORY_FAILED", e instanceof Error ? e.message : "git commit failed");
  }
  if (!asRecord(reply) || reply["ok"] === false) {
    throw makeError("TEST_FACTORY_FAILED", "git commit failed");
  }
  const commit = asString(reply["commit"]) || "";
  if (reply["ok"] !== true && commit.length === 0) {
    throw makeError("TEST_FACTORY_FAILED", "git commit failed");
  }
  const landed: Record<string, unknown> = { ok: true, status: "landed", passed: true, part: part, contractId: contractId, waveId: waveId, branch: "build/" + part, paths: paths, path: paths[0], commit: commit, message: message };
  return { "landed-wave-parts": landed };
}
