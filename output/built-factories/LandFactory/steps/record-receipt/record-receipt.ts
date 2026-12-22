export async function executeRecordReceipt(input: Record<string, unknown>, deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const validated = ((input as Record<string, any>)["validated-request"] ?? {}) as Record<string, any>;
  const change = ((input as Record<string, any>)["change"] ?? {}) as Record<string, any>;
  const unitReceipt = ((input as Record<string, any>)["unit-receipt"] ?? {}) as Record<string, any>;
  const comparison = ((input as Record<string, any>)["comparison"] ?? {}) as Record<string, any>;
  const blockingPartsRaw = (input as Record<string, any>)["blocking-parts"];
  const blockingParts: any[] = Array.isArray(blockingPartsRaw) ? blockingPartsRaw : [];
  const mergeResult = ((input as Record<string, any>)["merge-result"] ?? {}) as Record<string, any>;

  const status = mergeResult.status ?? null;
  const mode = change.mode ?? null;
  const pr = change.pr ?? null;
  const item = validated.item ?? null;
  const baseBranch = change.baseBranch ?? null;
  const baseCommit = mergeResult.baseCommit ?? null;
  const headCommit = mergeResult.headCommit ?? null;
  const mergeCommit = mergeResult.mergeCommit ?? null;
  const rows: any[] = Array.isArray(unitReceipt.rows) ? unitReceipt.rows : [];
  const unitsRun = rows.length;
  const reused = unitReceipt.cached ?? 0;
  const unitsMs = unitReceipt.elapsedMs ?? 0;
  const knownEntries: any[] = Array.isArray(comparison.known) ? comparison.known : [];
  const known = knownEntries.length;
  const tolerated = comparison.tolerated ?? [];
  const skippedBy = validated.skipTests ? (validated.by ?? null) : null;
  const skipReason = validated.skipTests ? (validated.skipReason ?? null) : null;
  const acceptedBy = validated.acceptTolerances ? (validated.by ?? null) : null;

  const hasNotInPrototype = Array.isArray(comparison.notInPrototype) && comparison.notInPrototype.length > 0;
  const hasNotApplicable = Array.isArray(comparison.notApplicable) && comparison.notApplicable.length > 0;

  const clean = (v: any): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 300);

  const groupsText = (entries: any[]): string => {
    type Group = { kind: "part"; part: string; states: string[] } | { kind: "orphan"; text: string };
    const groups: Group[] = [];
    const byPart = new Map<string, { states: string[]; group: Group }>();
    for (const entry of entries) {
      const part = entry ? entry.part : null;
      const state = entry ? entry.state : null;
      const id = entry ? entry.id : null;
      if (part && state) {
        const existing = byPart.get(String(part));
        if (existing) {
          if (!existing.states.includes(String(state))) existing.states.push(String(state));
        } else {
          const g: Group = { kind: "part", part: String(part), states: [String(state)] };
          groups.push(g);
          byPart.set(String(part), { states: (g as any).states, group: g });
        }
      } else {
        groups.push({ kind: "orphan", text: String(id ?? "") });
      }
    }
    return groups.map((g) => g.kind === "part" ? `${g.part} (${g.states.join(", ")})` : g.text).join("; ");
  };

  const x = pr !== null && pr !== undefined && pr !== "" ? `#${pr}` : "sweep";
  const lines: string[] = [];
  if (status === "merged") {
    lines.push(`Merged ${x} ${String(mergeCommit ?? "").slice(0, 12)}`);
  } else if (status === "blocked") {
    lines.push(`Blocked ${x}: ${mergeResult.reason ?? ""}`);
  } else {
    lines.push(`Must be retried ${x}: ${mergeResult.reason ?? ""}`);
  }
  lines.push(`Units checked: ${unitsRun}, reused from earlier runs: ${reused}, known failures: ${known}`);
  if (validated.skipTests) {
    lines.push(`Tests skipped by ${validated.by ?? ""}: ${validated.skipReason ?? ""}`);
  }
  if (validated.acceptTolerances) {
    lines.push(`Tolerances accepted by ${validated.by ?? ""}`);
  }
  const blockingToShow = blockingParts.slice(0, 20);
  for (const b of blockingToShow) {
    const partsJoined = Array.isArray(b?.parts) ? b.parts.join(", ") : (b?.parts ? String(b.parts) : "");
    const pullsSeg = Array.isArray(b?.pulls) && b.pulls.length > 0 ? `; pulls ${b.pulls.map((p: any) => `#${p}`).join(", ")}` : "";
    lines.push(`- ${b?.id}: ${partsJoined}${pullsSeg}; ${b?.reason ?? ""}`);
  }
  if (blockingParts.length > 20) {
    lines.push(`and ${blockingParts.length - 20} more`);
  }
  const changedKnown = knownEntries.filter((e: any) => e && e.baseReason);
  const changedToShow = changedKnown.slice(0, 20);
  for (const e of changedToShow) {
    lines.push(`- ${e.id} fails here and on the base with different errors. Now: ${clean(e.reason)} Base: ${clean(e.baseReason)}`);
  }
  if (changedKnown.length > 20) {
    lines.push(`and ${changedKnown.length - 20} more with different errors`);
  }
  if (hasNotInPrototype) {
    lines.push(`Not in the prototype, not checked: ${groupsText(comparison.notInPrototype)}`);
  }
  if (hasNotApplicable) {
    lines.push(`Not applicable: ${groupsText(comparison.notApplicable)}`);
  }
  const note = lines.join("\n");

  let noteRecorded = false;
  if (item) {
    try {
      const result: any = await deps.tracker("note", { item, body: note });
      noteRecorded = !(result && result.ok === false);
    } catch {
      noteRecorded = false;
    }
  }

  const receipt: Record<string, any> = {
    status,
    mode,
    pr,
    item,
    baseBranch,
    baseCommit,
    headCommit,
    mergeCommit,
    unitsRun,
    reused,
    unitsMs,
    known,
    blocking: blockingPartsRaw ?? blockingParts,
    tolerated,
    skippedBy,
    skipReason,
    acceptedBy,
    noteRecorded,
    note,
  };
  if (hasNotInPrototype) receipt.notInPrototype = comparison.notInPrototype;
  if (hasNotApplicable) receipt.notApplicable = comparison.notApplicable;
  return { receipt };
}
