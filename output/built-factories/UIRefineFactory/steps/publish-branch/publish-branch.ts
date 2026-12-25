export async function executePublishBranch(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "pull-request": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const req = (input?.["validated-request"] ?? {}) as Record<string, unknown>;
  const item = req["item"];
  const page = req["page"];
  const best = (req["best"] ?? {}) as Record<string, unknown>;
  const branch = "build/" + String(item ?? "");
  const draft = req["decision"] !== "land";
  try {
    await deps.git("push-branch", { branch, expectedCommit: best["commit"] });
  } catch {
    return { "published-pull": { number: null, url: null, draft: true, error: "The branch could not be pushed" } };
  }
  const history = Array.isArray(req["history"]) ? (req["history"] as Array<Record<string, unknown>>) : [];
  const rounds = history.filter((entry) => typeof entry?.["round"] === "number" && (entry["round"] as number) >= 1).length;
  const reason = req["reason"] ? String(req["reason"]) : "none";
  const title = "fix: refine " + String(page ?? "") + " toward its prototype";
  const body = ["Tracker item " + String(item ?? ""), "Rounds: " + String(rounds), "Reason: " + reason].join("\n");
  try {
    const result = await deps["pull-request"]("open", { branch, title, body, draft });
    if (typeof result?.["number"] !== "number") {
      return { "published-pull": { number: null, url: null, draft: true, error: "The pull request could not be opened" } };
    }
    return { "published-pull": { number: result["number"], url: result["url"] ?? null, draft: typeof result["draft"] === "boolean" ? result["draft"] : draft, error: null } };
  } catch {
    return { "published-pull": { number: null, url: null, draft: true, error: "The pull request could not be opened" } };
  }
}
