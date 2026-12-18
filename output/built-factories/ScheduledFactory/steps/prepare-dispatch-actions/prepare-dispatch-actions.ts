export async function executePrepareDispatchActions(input: Record<string, unknown>, deps: { schedules: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  try {
    if (!input || typeof input !== "object") {
      throw fail("NO_SCHEDULES", "grouped-schedules input is required");
    }
    const grouped: any = (input as Record<string, unknown>)["grouped-schedules"];
    if (grouped === undefined || grouped === null) {
      throw fail("NO_SCHEDULES", "grouped-schedules input is required");
    }
    let rawList: any[] = [];
    if (Array.isArray(grouped)) {
      rawList = grouped;
    } else if (typeof grouped === "object") {
      if (Array.isArray(grouped.all) && grouped.all.length > 0) {
        rawList = grouped.all;
      } else {
        if (Array.isArray(grouped.active)) rawList = rawList.concat(grouped.active);
        if (Array.isArray(grouped.paused)) rawList = rawList.concat(grouped.paused);
        if (rawList.length === 0 && Array.isArray(grouped.all)) rawList = grouped.all.slice();
      }
    } else {
      throw fail("READ_FAILED", "grouped-schedules must be an object");
    }
    if (!Array.isArray(rawList) || rawList.length === 0) {
      throw fail("NO_SCHEDULES", "no schedules found in grouped-schedules");
    }
    const schedules: any[] = [];
    const actions: any[] = [];
    for (const item of rawList) {
      if (!item || typeof item !== "object") continue;
      const s: any = item;
      const id = typeof s.id === "string" && s.id.length > 0 ? s.id : "";
      if (!id) continue;
      const name = typeof s.name === "string" && s.name.length > 0 ? s.name : id;
      const enabled = s.enabled !== false && s.status !== "paused";
      const status = typeof s.status === "string" && s.status.length > 0 ? s.status : enabled ? "active" : "paused";
      const entry: any = {
        id,
        scheduleId: id,
        name,
        cron: typeof s.cron === "string" ? s.cron : "",
        cadence: typeof s.cadence === "string" ? s.cadence : "",
        nextRun: s.nextRun ?? null,
        nextRunLabel: typeof s.nextRunLabel === "string" ? s.nextRunLabel : "",
        enabled,
        status,
        actions: []
      };
      const addAction = (action: string, label: string) => {
        const a: any = {
          id: `${id}:${action}`,
          scheduleId: id,
          scheduleName: name,
          action,
          type: action,
          label,
          enabled: true,
          status,
          cron: entry.cron,
          cadence: entry.cadence,
          nextRun: entry.nextRun,
          nextRunLabel: entry.nextRunLabel,
          request: { id, action, name, cron: entry.cron, enabled, status }
        };
        entry.actions.push(a);
        actions.push(a);
      };
      if (enabled) addAction("pause", `Pause ${name}`);
      else addAction("resume", `Resume ${name}`);
      addAction("run-now", `Run now: ${name}`);
      schedules.push(entry);
    }
    if (schedules.length === 0) {
      throw fail("READ_FAILED", "grouped-schedules contained no valid schedules");
    }
    const dispatchActions: any = {
      actions,
      schedules,
      count: schedules.length,
      actionCount: actions.length,
      hasActive: schedules.some((s: any) => s.enabled),
      hasPaused: schedules.some((s: any) => !s.enabled),
      activeIds: schedules.filter((s: any) => s.enabled).map((s: any) => s.id),
      pausedIds: schedules.filter((s: any) => !s.enabled).map((s: any) => s.id)
    };
    return { "dispatch-actions": dispatchActions };
  } catch (err: any) {
    if (err && (err.code === "NO_SCHEDULES" || err.code === "READ_FAILED")) throw err;
    throw fail("READ_FAILED", err && typeof err.message === "string" ? err.message : "failed to prepare dispatch actions");
  }
}
