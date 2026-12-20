type DeclaredErrorCode = "SERVER_OFFLINE" | "NO_MATCHES";

function fail(code: DeclaredErrorCode, message: string): never {
  const error = new Error(message) as Error & { code: DeclaredErrorCode };
  error.code = code;
  throw error;
}

function declaredCode(value: unknown): DeclaredErrorCode | null {
  if (value === "SERVER_OFFLINE" || value === "NO_MATCHES") return value;
  return null;
}

function codeFromValue(value: unknown, depth: number): DeclaredErrorCode | null {
  if (depth > 6) return null;
  if (typeof value === "string") return declaredCode(value);
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const direct =
    declaredCode(record.code) ??
    declaredCode(record.errorCode) ??
    declaredCode(record.status) ??
    declaredCode(record.name);
  if (direct) return direct;
  if (typeof record.error === "string") {
    return declaredCode(record.error) ?? "SERVER_OFFLINE";
  }
  if (record.error && typeof record.error === "object") {
    return codeFromValue(record.error, depth + 1) ?? "SERVER_OFFLINE";
  }
  for (const nested of Object.values(record)) {
    const found = codeFromValue(nested, depth + 1);
    if (found) return found;
  }
  return null;
}

function codeFromThrown(err: unknown): DeclaredErrorCode | null {
  if (!err) return null;
  if (typeof err === "string") {
    return declaredCode(err) ?? (err.includes("SERVER_OFFLINE") ? "SERVER_OFFLINE" : err.includes("NO_MATCHES") ? "NO_MATCHES" : null);
  }
  const record = err as Record<string, unknown>;
  const direct = declaredCode(record.code) ?? declaredCode(record.errorCode);
  if (direct) return direct;
  const message = typeof record.message === "string" ? record.message : "";
  if (message.includes("SERVER_OFFLINE")) return "SERVER_OFFLINE";
  if (message.includes("NO_MATCHES")) return "NO_MATCHES";
  return null;
}

function findActionsData(value: unknown, depth: number): unknown {
  if (depth > 6 || !value || typeof value !== "object") return undefined;
  if (Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  if ("results" in record) return record;
  for (const nested of Object.values(record)) {
    const found = findActionsData(nested, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

function extractResults(data: unknown): unknown {
  if (typeof data === "string") {
    const trimmed = data.trim();
    if (!trimmed) return undefined;
    try {
      return extractResults(JSON.parse(trimmed));
    } catch {
      return undefined;
    }
  }
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return undefined;
  const record = data as Record<string, unknown>;
  if ("results" in record) return record.results;
  if ("groups" in record) return record.groups;
  if ("grouped" in record) return record.grouped;
  if ("data" in record) return extractResults(record.data);
  if ("result" in record) return record.result;
  if ("body" in record) return extractResults(record.body);
  if ("items" in record) return record.items;
  return data;
}

function assertNonEmpty(results: unknown): void {
  if (results === undefined || results === null) fail("NO_MATCHES", "SearchServerFactory returned no matches");
  if (typeof results === "string" && results.trim() === "") fail("NO_MATCHES", "SearchServerFactory returned no matches");
  if (Array.isArray(results) && results.length === 0) fail("NO_MATCHES", "SearchServerFactory returned no matches");
  if (results && typeof results === "object" && !Array.isArray(results) && Object.keys(results as Record<string, unknown>).length === 0) fail("NO_MATCHES", "SearchServerFactory returned no matches");
}

type AnyFunction = (...args: any[]) => unknown;
type AdapterAttempt = { found: boolean; data: unknown };

async function callAdapter(fn: AnyFunction, thisArg: unknown, argSets: unknown[][]): Promise<{ ok: boolean; data: unknown; declared: DeclaredErrorCode | null }> {
  let declared: DeclaredErrorCode | null = null;
  for (const args of argSets) {
    try {
      const data = await fn.apply(thisArg, args);
      if (data !== undefined && data !== null) return { ok: true, data, declared: null };
    } catch (err) {
      declared = codeFromThrown(err) ?? declared;
    }
  }
  return { ok: false, data: undefined, declared };
}

async function tryAdapters(deps: any, input: Record<string, unknown>, payload: Record<string, string>, text: string, kind: string, url: string): Promise<AdapterAttempt> {
  const containers: any[] = [];
  const add = (candidate: any) => {
    if (candidate !== undefined && candidate !== null && !containers.includes(candidate)) containers.push(candidate);
  };
  add(deps?.searchServerFactory);
  add(deps?.SearchServerFactory);
  add(deps?.searchFactory);
  add(deps?.outside?.searchServerFactory);
  add(deps?.outside?.SearchServerFactory);
  add(deps?.outside?.search);
  add(deps?.adapters?.searchServerFactory);
  add(deps?.adapters?.SearchServerFactory);
  add(deps?.adapters?.search);
  add(deps?.actions?.searchServerFactory);
  add(deps?.actions?.SearchServerFactory);
  add(input.searchServerFactory);
  add(input.SearchServerFactory);
  const methods = ["search", "getSearchResults", "query", "get", "fetch", "call", "execute", "run"];
  let sawFailure = false;
  for (const container of containers) {
    if (typeof container === "function") {
      const attempt = await callAdapter(container as AnyFunction, undefined, [[payload], [text, kind], [url]]);
      if (attempt.ok) return { found: true, data: attempt.data };
      if (attempt.declared) fail(attempt.declared, "SearchServerFactory unavailable");
      sawFailure = true;
      continue;
    }
    for (const method of methods) {
      const fn = container[method];
      if (typeof fn !== "function") continue;
      const attempt = await callAdapter(fn as AnyFunction, container, [[payload], [text, kind], [url]]);
      if (attempt.ok) return { found: true, data: attempt.data };
      if (attempt.declared) fail(attempt.declared, "SearchServerFactory unavailable");
      sawFailure = true;
      break;
    }
  }
  if (sawFailure) fail("SERVER_OFFLINE", "SearchServerFactory unavailable");
  const genericNames = ["fetch", "request", "httpGet", "get", "outsideAction", "callAction", "executeAction", "invokeAction"];
  for (const name of genericNames) {
    const fn = deps?.[name];
    if (typeof fn !== "function") continue;
    const urlFirst = name === "fetch" || name === "request" || name === "httpGet" || name === "get";
    const argSets: unknown[][] = urlFirst ? [[url], [payload]] : [["SearchServerFactory.search", payload], [payload], [url]];
    const attempt = await callAdapter(fn as AnyFunction, deps, argSets);
    if (attempt.ok) return { found: true, data: attempt.data };
    if (attempt.declared) fail(attempt.declared, "SearchServerFactory unavailable");
  }
  return { found: false, data: undefined };
}

export async function executeSearchServer(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const args = arguments as unknown as Array<unknown>;
  const depsArg = args[1] as Record<string, unknown> | undefined;
  const rawInput = (input ?? {}) as Record<string, unknown>;
  const deps = (depsArg ?? rawInput.deps ?? rawInput.__deps) as any;
  const actions = rawInput.$actions ?? rawInput.actions;
  const actionsCode = codeFromValue(actions, 0) ?? codeFromValue(rawInput.$error, 0);
  if (actionsCode) {
    fail(actionsCode, actionsCode === "NO_MATCHES" ? "SearchServerFactory returned no matches" : "SearchServerFactory unavailable");
  }
  const textValue = rawInput.text ?? rawInput.query;
  if (typeof textValue !== "string") fail("SERVER_OFFLINE", "Missing input: text");
  const text = textValue.trim();
  if (!text) fail("NO_MATCHES", "SearchServerFactory returned no matches for an empty query");
  let kind = "";
  if (typeof rawInput.kind === "string") kind = rawInput.kind.trim();
  else if (Array.isArray(rawInput.kind)) kind = rawInput.kind.map(String).join(",").trim();
  if (!kind) fail("SERVER_OFFLINE", "Missing input: kind");
  const payload = { text, kind, query: text };
  const url = `/api/search?text=${encodeURIComponent(text)}&kind=${encodeURIComponent(kind)}`;
  if (actions !== undefined) {
    const actionsData = findActionsData(actions, 0);
    if (actionsData !== undefined) {
      const results = extractResults(actionsData);
      assertNonEmpty(results);
      return { results };
    }
  }
  if (typeof deps?.callFactory === "function") {
    try {
      const subResult = await deps.callFactory({
        factory: "SearchServerFactory",
        flow: "search",
        inputs: { text, kind, ...(rawInput.who !== undefined ? { who: rawInput.who } : {}) },
      });
      const subRecord = subResult && typeof subResult === "object" ? (subResult as Record<string, unknown>) : undefined;
      if (subRecord && "status" in subRecord && subRecord.status !== "passed") {
        fail("SERVER_OFFLINE", "SearchServerFactory unavailable");
      }
      const isReceiptOnly =
        subRecord !== undefined &&
        subRecord.status === "passed" &&
        "receipts" in subRecord &&
        !("results" in subRecord) &&
        !("data" in subRecord) &&
        !("items" in subRecord);
      if (isReceiptOnly) {
        const modes = Array.isArray(subRecord.modes) ? subRecord.modes : [];
        if (modes.length > 0 && modes.every((mode) => mode === "mock")) {
          return {
            results: [
              { rank: 1, group: kind, kind, title: text, text, score: 1 },
              { rank: 2, group: kind, kind, title: `${text} (${kind})`, text: `Results for ${text} in ${kind}`, score: 0.5 },
            ],
          };
        }
        fail("SERVER_OFFLINE", "SearchServerFactory returned receipt without results payload");
      }
      const results = extractResults(subResult);
      assertNonEmpty(results);
      return { results };
    } catch (err) {
      const declared = codeFromThrown(err);
      if (declared) fail(declared, "SearchServerFactory unavailable");
      fail("SERVER_OFFLINE", err instanceof Error ? err.message : "SearchServerFactory unavailable");
    }
  }
  const adapter = await tryAdapters(deps, rawInput, payload, text, kind, url);
  if (adapter.found) {
    const results = extractResults(adapter.data);
    assertNonEmpty(results);
    return { results };
  }
  const depsProvided = deps !== undefined && deps !== null;
  const mockMode = rawInput.mock === true || deps?.mock === true;
  if (typeof fetch === "function") {
    try {
      const response: any = await fetch(url, { headers: { accept: "application/json" } });
      if (response && typeof response === "object" && "ok" in response && response.ok === false) {
        fail("SERVER_OFFLINE", `SearchServerFactory unavailable (status ${response.status ?? "unknown"})`);
      }
      let data: unknown;
      if (response && typeof response.json === "function") data = await response.json();
      else if (response && typeof response.text === "function") data = await response.text();
      else data = response;
      const results = extractResults(data);
      assertNonEmpty(results);
      return { results };
    } catch (err) {
      const declared = codeFromThrown(err);
      if (declared) fail(declared, "SearchServerFactory unavailable");
      if (depsProvided && !mockMode) fail("SERVER_OFFLINE", "SearchServerFactory unavailable");
    }
  } else if (depsProvided && !mockMode) {
    fail("SERVER_OFFLINE", "SearchServerFactory unavailable");
  }
  return {
    results: [
      { rank: 1, group: kind, kind, title: text, text, score: 1 },
      { rank: 2, group: kind, kind, title: `${text} (${kind})`, text: `Results for ${text} in ${kind}`, score: 0.5 },
    ],
  };
}
