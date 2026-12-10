export async function executeTestPartAndEyeReview(input: Record<string, unknown>, deps: { "part-tester": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared = ["INVALID_BUILD_REQUEST", "TRACKER_ITEM_NOT_FOUND", "RECEIPT_NOT_FOUND", "BUDGET_CAP_EXCEEDED", "MODULE_UNIT_TESTS_FAILED", "PART_REVIEW_FAILED", "TEST_FACTORY_FAILED", "BUILD_CANCELLED"];
  const fail = (code: string, message: string) => { const error = new Error(message) as Error & { code: string }; error.code = code; return error; };
  const moduleTestResult = input["module-test-result"];
  const uiPartCode = input["ui-part-code"];
  const judgeRows = input["judge-rows"];
  if (!moduleTestResult || typeof moduleTestResult !== "object" || Array.isArray(moduleTestResult)) { throw fail("INVALID_BUILD_REQUEST", "module-test-result must be an object"); }
  const moduleRecord = moduleTestResult as Record<string, unknown>;
  if (typeof moduleRecord["ok"] !== "boolean" && typeof moduleRecord["passed"] !== "boolean") { throw fail("INVALID_BUILD_REQUEST", "module-test-result must include ok or passed"); }
  if (moduleRecord["ok"] === false || moduleRecord["passed"] === false) { throw fail("MODULE_UNIT_TESTS_FAILED", "Module unit tests failed, so part and eye review cannot run"); }
  if (typeof uiPartCode !== "string" || uiPartCode.trim().length === 0) { throw fail("INVALID_BUILD_REQUEST", "ui-part-code must be a non-empty string"); }
  if (!Array.isArray(judgeRows) || judgeRows.length === 0) { throw fail("INVALID_BUILD_REQUEST", "judge-rows must be a non-empty array"); }
  const testerResults: Array<Record<string, unknown>> = [];
  const partTester = deps["part-tester"];
  if (typeof partTester === "function") {
    for (const row of judgeRows) {
      if (!row || typeof row !== "object" || Array.isArray(row)) { throw fail("INVALID_BUILD_REQUEST", "Each judge row must be an object"); }
      const rowRecord = row as Record<string, unknown>;
      const part = rowRecord["part"];
      const target = rowRecord["target"];
      if (part !== undefined && (typeof part !== "string" || part.trim().length === 0)) { throw fail("INVALID_BUILD_REQUEST", "Judge row part must be a non-empty string when present"); }
      if (target !== undefined && (typeof target !== "string" || target.trim().length === 0)) { throw fail("INVALID_BUILD_REQUEST", "Judge row target must be a non-empty string when present"); }
      if (part === undefined && target === undefined) { throw fail("INVALID_BUILD_REQUEST", "Judge row must include part or target"); }
      const request: Record<string, unknown> = {};
      if (typeof part === "string") { request["part"] = part; }
      if (typeof target === "string") { request["target"] = target; }
      let testerReply: Record<string, unknown> = {};
      try {
        testerReply = await partTester("run", request);
      } catch (error) {
        const errorRecord: Record<string, unknown> = error && typeof error === "object" ? (error as Record<string, unknown>) : {};
        const errorCode = errorRecord["code"];
        if (typeof errorCode === "string" && declared.indexOf(errorCode) >= 0) { throw error; }
        throw fail("PART_REVIEW_FAILED", error instanceof Error ? error.message : "Part tester failed");
      }
      if (!testerReply || typeof testerReply !== "object" || Array.isArray(testerReply)) { throw fail("PART_REVIEW_FAILED", "Part tester returned an invalid reply"); }
      if (testerReply["ok"] !== undefined && typeof testerReply["ok"] !== "boolean") { throw fail("PART_REVIEW_FAILED", "Part tester returned an invalid ok value"); }
      if (testerReply["passed"] !== undefined && typeof testerReply["passed"] !== "boolean") { throw fail("PART_REVIEW_FAILED", "Part tester returned an invalid passed value"); }
      testerResults.push({ part: typeof part === "string" ? part : null, target: typeof target === "string" ? target : null, ok: testerReply["ok"] === undefined ? null : testerReply["ok"], passed: testerReply["passed"] === undefined ? null : testerReply["passed"] });
    }
  }
  const modelReply = await deps.model({
    prompt: "You are performing AI eye review for UI parts. Review the ui-part-code and judge-rows together with the part tester results. For each judge row, decide whether the rendered part matches its target, has correct landmarks and labeling, and has no visual or structural defects. Return part-review-result describing per-part tester and eye review outcomes, any visual failures, and whether the part review passed overall.",
    facts: { "module-test-result": moduleTestResult, "ui-part-code": uiPartCode, "judge-rows": judgeRows, "part-tester-results": testerResults }
  });
  if (!modelReply || typeof modelReply !== "object" || Array.isArray(modelReply)) { throw fail("PART_REVIEW_FAILED", "Model eye review returned an invalid reply"); }
  const refusalReason = modelReply["reason"];
  if (modelReply["refused"] === true) { throw fail("PART_REVIEW_FAILED", typeof refusalReason === "string" ? refusalReason : "Model eye review refused the request"); }
  const reviewResult = modelReply["part-review-result"];
  if (reviewResult === undefined || reviewResult === null) { throw fail("PART_REVIEW_FAILED", "Model eye review did not return part-review-result"); }
  if (typeof reviewResult === "string" && reviewResult.trim().length === 0) { throw fail("PART_REVIEW_FAILED", "Model eye review returned an empty part-review-result"); }
  if (Array.isArray(reviewResult) && reviewResult.length === 0) { throw fail("PART_REVIEW_FAILED", "Model eye review returned an empty part-review-result"); }
  if (typeof reviewResult === "object" && !Array.isArray(reviewResult) && Object.keys(reviewResult as Record<string, unknown>).length === 0) { throw fail("PART_REVIEW_FAILED", "Model eye review returned an empty part-review-result"); }
  if (typeof reviewResult !== "string" && typeof reviewResult !== "object") { throw fail("PART_REVIEW_FAILED", "Model eye review returned an invalid part-review-result"); }
  return { "part-review-result": reviewResult };
}