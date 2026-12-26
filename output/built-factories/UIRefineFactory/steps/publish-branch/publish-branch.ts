type PullRequest = (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;

function failedPull(error: string): Record<string, unknown> {
  return { "published-pull": { number: null, url: null, draft: true, error } };
}

function pullBody(req: Record<string, unknown>): string {
  const history = Array.isArray(req["history"]) ? (req["history"] as Array<Record<string, unknown>>) : [];
  const rounds = history.filter((entry) => typeof entry?.["round"] === "number" && (entry["round"] as number) >= 1).length;
  const reason = req["reason"] ? String(req["reason"]) : "none";
  return ["Tracker item " + String(req["item"] ?? ""), "Rounds: " + String(rounds), "Reason: " + reason].join("\n");
}

async function openPull(open: PullRequest, request: { branch: string; title: string; body: string; draft: boolean }): Promise<Record<string, unknown>> {
  try {
    const result = await open("open", request);
    if (typeof result?.["number"] !== "number") return failedPull("The pull request could not be opened");
    const draft = typeof result["draft"] === "boolean" ? result["draft"] : request.draft;
    return { "published-pull": { number: result["number"], url: result["url"] ?? null, draft, error: null } };
  } catch {
    return failedPull("The pull request could not be opened");
  }
}

export async function executePublishBranch(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "pull-request": PullRequest }): Promise<Record<string, unknown>> {
  const req = (input?.["validated-request"] ?? {}) as Record<string, unknown>;
  const best = (req["best"] ?? {}) as Record<string, unknown>;
  const branch = "build/" + String(req["item"] ?? "");
  const draft = req["decision"] !== "land";
  try {
    await deps.git("push-branch", { branch, expectedCommit: best["commit"] });
  } catch {
    return failedPull("The branch could not be pushed");
  }
  const title = "fix: refine " + String(req["page"] ?? "") + " toward its prototype";
  return openPull(deps["pull-request"], { branch, title, body: pullBody(req), draft });
}
