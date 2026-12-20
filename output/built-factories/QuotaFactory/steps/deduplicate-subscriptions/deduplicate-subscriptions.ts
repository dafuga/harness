export async function executeDeduplicateSubscriptions(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("NOT_MEASURED", "readings input is required");
  }
  const subKeys = ["subscriptionId", "subscription_id", "subscriptionID", "subId", "sub_id"];
  const acctKeys = ["accountId", "account_id", "accountID", "scopedAccountId", "accountScope", "account"];
  const timeKeys = ["timestamp", "measuredAt", "observedAt", "recordedAt", "updatedAt", "time", "ts", "date", "at"];
  const machineKeys = ["machineId", "machine_id", "sourceMachine", "originMachine"];
  function pick(obj: Record<string, unknown>, keys: string[]): unknown {
    for (const k of keys) {
      const v = obj[k];
      if (v !== undefined && v !== null && v !== "") {
        return v;
      }
    }
    return undefined;
  }
  function asString(v: unknown): string | undefined {
    if (typeof v === "string" && v.trim() !== "") {
      return v;
    }
    if (typeof v === "number" && Number.isFinite(v)) {
      return String(v);
    }
    return undefined;
  }
  function subset(obj: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const k of [...acctKeys, ...timeKeys, ...machineKeys]) {
      if (obj[k] !== undefined && obj[k] !== null) {
        out[k] = obj[k];
      }
    }
    return out;
  }
  function isScopeMarker(v: string | undefined): boolean {
    if (!v) {
      return false;
    }
    return ["this-account", "this_account", "thisAccount", "current-account", "currentAccount", "current", "scoped"].indexOf(v) !== -1;
  }
  function getAccount(r: Record<string, unknown>): string | undefined {
    return asString(pick(r, acctKeys));
  }
  function getSubId(r: Record<string, unknown>): string | undefined {
    const direct = asString(pick(r, subKeys));
    if (direct) {
      return direct;
    }
    const sub = r.subscription;
    if (sub && typeof sub === "object" && !Array.isArray(sub)) {
      const nested = asString(pick(sub as Record<string, unknown>, ["id", ...subKeys]));
      if (nested) {
        return nested;
      }
    }
    return asString(r.id);
  }
  function getTime(r: Record<string, unknown>): number {
    const v = pick(r, timeKeys);
    if (typeof v === "number" && Number.isFinite(v)) {
      return v;
    }
    if (typeof v === "string" && v.trim() !== "") {
      const trimmed = v.trim();
      const num = Number(trimmed);
      if (Number.isFinite(num)) {
        return num;
      }
      const parsed = Date.parse(trimmed);
      if (!Number.isNaN(parsed)) {
        return parsed;
      }
    }
    fail("SUBSCRIPTION_NOT_MEASURED", "reading is missing a valid timestamp");
  }
  let targetAccount = asString(pick(input, acctKeys));
  if (targetAccount && isScopeMarker(targetAccount)) {
    targetAccount = undefined;
  }
  const raw = input.readings;
  let list: unknown[] | undefined;
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object") {
    const ro = raw as Record<string, unknown>;
    if (!targetAccount) {
      const ra = asString(pick(ro, acctKeys));
      if (ra && !isScopeMarker(ra)) {
        targetAccount = ra;
      }
    }
    const nested = pick(ro, ["readings", "items", "subscriptions", "values", "records"]);
    if (Array.isArray(nested)) {
      list = nested;
    } else if (getSubId(ro)) {
      list = [ro];
    } else {
      const vals = Object.values(ro).filter((v) => v && typeof v === "object" && !Array.isArray(v));
      if (vals.length > 0) {
        list = vals;
      }
    }
  }
  if (!list) {
    fail("NOT_MEASURED", "readings must be a list of subscription readings");
  }
  const flat: Record<string, unknown>[] = [];
  function pushEntry(entry: unknown, inherited: Record<string, unknown>): void {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      fail("SUBSCRIPTION_NOT_MEASURED", "each reading must be an object");
    }
    const e = entry as Record<string, unknown>;
    const arr = pick(e, ["subscriptions", "readings", "items", "records"]);
    const hasOwnSub = asString(pick(e, subKeys)) !== undefined;
    if (Array.isArray(arr) && !hasOwnSub) {
      const nextInherited = { ...inherited, ...subset(e) };
      for (const child of arr) {
        pushEntry(child, nextInherited);
      }
      return;
    }
    flat.push({ ...inherited, ...e });
  }
  for (const entry of list as unknown[]) {
    pushEntry(entry, {});
  }
  if (flat.length === 0) {
    fail("NOT_MEASURED", "readings is empty; nothing was measured");
  }
  let flaggedOnly = false;
  let flagAccount: string | undefined;
  for (const r of flat) {
    const flagged = r.thisAccount === true || r.isThisAccount === true || r.currentAccount === true || r.isCurrentAccount === true || r.scopedToThisAccount === true || isScopeMarker(asString(r.scope)) || isScopeMarker(getAccount(r));
    if (flagged) {
      flaggedOnly = true;
      if (!flagAccount) {
        const a = getAccount(r);
        if (a && !isScopeMarker(a)) {
          flagAccount = a;
        }
      }
    }
  }
  if (!targetAccount && flagAccount) {
    targetAccount = flagAccount;
  }
  if (!targetAccount && !flaggedOnly) {
    for (const r of flat) {
      const a = getAccount(r);
      if (a && !isScopeMarker(a)) {
        targetAccount = a;
        break;
      }
    }
  }
  const scoped = flat.filter((r) => {
    if (flaggedOnly && !targetAccount) {
      return r.thisAccount === true || r.isThisAccount === true || r.currentAccount === true || r.isCurrentAccount === true || r.scopedToThisAccount === true || isScopeMarker(asString(r.scope)) || isScopeMarker(getAccount(r));
    }
    const a = getAccount(r);
    if (!a || isScopeMarker(a)) {
      return true;
    }
    if (!targetAccount) {
      return true;
    }
    return a === targetAccount;
  });
  if (scoped.length === 0) {
    fail("SUBSCRIPTION_NOT_MEASURED", "no readings are scoped to this account");
  }
  const byId = new Map<string, { reading: Record<string, unknown>; time: number }>();
  const order: string[] = [];
  for (const r of scoped) {
    const sid = getSubId(r);
    if (!sid) {
      fail("SUBSCRIPTION_NOT_MEASURED", "reading is missing an opaque subscription ID");
    }
    const t = getTime(r);
    const existing = byId.get(sid as string);
    if (!existing) {
      byId.set(sid as string, { reading: r, time: t });
      order.push(sid as string);
    } else if (t >= existing.time) {
      byId.set(sid as string, { reading: r, time: t });
    }
  }
  const deduplicated = order.map((sid) => ({ ...(byId.get(sid) as { reading: Record<string, unknown> }).reading }));
  return { "deduplicated-readings": deduplicated };
}
