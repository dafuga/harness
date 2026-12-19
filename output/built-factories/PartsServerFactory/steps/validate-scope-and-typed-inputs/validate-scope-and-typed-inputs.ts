export async function executeValidateScopeAndTypedInputs(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const BS = String.fromCharCode(92);
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
  }
  function normKey(k: string): string {
    return k.toLowerCase().replace(/[^a-z0-9]/g, "");
  }
  function getCI(obj: Record<string, unknown>, names: string[]): { found: boolean; value: unknown } {
    const targets = names.map(normKey);
    for (let i = 0; i < targets.length; i++) {
      for (const k of Object.keys(obj)) {
        if (normKey(k) === targets[i]) return { found: true, value: obj[k] };
      }
    }
    return { found: false, value: undefined };
  }
  const sensitiveExact = new Set(["token", "pwd", "pass", "password", "passwd", "secret", "apikey", "auth", "authorization", "cookie", "cookies", "credential", "credentials", "session", "sessionid", "accesstoken", "refreshtoken", "authtoken", "bearertoken", "privatekey", "secretkey", "clientsecret", "accesskey", "sessionkey"]);
  function isSensitiveKey(k: string): boolean {
    const n = normKey(k);
    if (sensitiveExact.has(n)) return true;
    return /secret|password|passwd|credential|apikey|privatekey|accesstoken|refreshtoken|authtoken/.test(n);
  }
  const commandKeyExact = new Set(["command", "cmd", "exec", "execute", "execution", "shell", "shellcommand", "runcommand", "oscommand", "systemcommand", "spawn", "commandline", "interpreter", "subprocess"]);
  function isCommandKey(k: string): boolean {
    const n = normKey(k);
    return commandKeyExact.has(n) || n.includes("command");
  }
  const pathKeyExact = new Set(["path", "filepath", "file", "filename", "directory", "dir", "folder", "location", "filelocation", "scriptpath", "executable", "exe", "binary", "pathname"]);
  function isPathKey(k: string): boolean {
    return pathKeyExact.has(normKey(k));
  }
  function hasBadControl(s: string): boolean {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if ((c < 32 && c !== 9) || c === 127) return true;
    }
    return false;
  }
  function hasInvalidKeyChar(k: string): boolean {
    return k.includes("/") || k.includes(BS) || k.includes(";") || k.includes("|") || k.includes("&") || k.includes("$") || k.includes("`") || k.includes("<") || k.includes(">") || hasBadControl(k);
  }
  const commandStart = /^(sh|bash|zsh|fish|powershell|pwsh|cmd|rm|chmod|chown|curl|wget|node|python3|python|ruby|perl|php|sudo|ssh|scp|kill)( |$)/i;
  const exeExts = [".exe", ".dll", ".so", ".bin", ".msi", ".com", ".scr", ".bat", ".cmd", ".ps1", ".sh", ".bash", ".zsh"];
  function hasExeExt(s: string): boolean {
    const l = s.toLowerCase();
    for (const e of exeExts) if (l.endsWith(e)) return true;
    return false;
  }
  function hintIsFileLike(hintNorm: string): boolean {
    return hintNorm.includes("script") || hintNorm.includes("executable") || hintNorm.includes("binary") || hintNorm.endsWith("path") || hintNorm.endsWith("filepath") || hintNorm.endsWith("filename");
  }
  function checkString(s: string, pathKey: boolean, hintNorm: string): void {
    if (hasBadControl(s)) fail("SCOPE_DENIED", "Input contains forbidden control characters.");
    const t = s.trim();
    if (commandStart.test(t)) fail("SCOPE_DENIED", "Input contains a forbidden command.");
    if (t.includes("$(") || t.includes("`") || t.includes("&&") || t.includes("||") || t.includes("${") || t.includes(";")) fail("SCOPE_DENIED", "Input contains a forbidden command pattern.");
    if (t.includes(" | ") || t.includes(">>") || t.includes("<<")) fail("SCOPE_DENIED", "Input contains a forbidden command pattern.");
    if (t.includes(" -c ") || t.includes(" -e ") || t.endsWith(" -c") || t.endsWith(" -e")) fail("SCOPE_DENIED", "Input contains a forbidden command pattern.");
    const lower = t.toLowerCase();
    const segs = t.split(BS).join("/").split("/");
    let isPath = false;
    if (t.startsWith("/") || t.startsWith(BS) || t.startsWith("~/") || t.startsWith("~" + BS) || t.startsWith("./") || t.startsWith("../")) isPath = true;
    if (segs.includes("..")) isPath = true;
    if (lower.startsWith("file:")) isPath = true;
    if (t.startsWith("~") && (t.includes("/") || t.includes(BS))) isPath = true;
    if (t.length >= 3 && t.charAt(1) === ":" && (t.charAt(2) === "/" || t.charAt(2) === BS)) isPath = true;
    if (isPath) fail("SCOPE_DENIED", "Input contains a forbidden path.");
    const exe = hasExeExt(t);
    if (pathKey) {
      if (t.includes("/") || t.includes(BS)) fail("SCOPE_DENIED", "Input contains a forbidden path.");
      if (exe) fail("SCOPE_DENIED", "Input contains a forbidden executable path.");
      return;
    }
    if (t.includes(BS)) fail("SCOPE_DENIED", "Input contains a forbidden path.");
    if (t.includes("/") && exe) fail("SCOPE_DENIED", "Input contains a forbidden executable path.");
    if (hintIsFileLike(hintNorm) && exe) fail("SCOPE_DENIED", "Input contains a forbidden executable path.");
  }
  function scanAndClone(v: unknown, depth: number, seen: Set<object>, pathKey: boolean, hintNorm: string): unknown {
    if (typeof v === "string") {
      checkString(v, pathKey, hintNorm);
      return v;
    }
    if (typeof v === "number") {
      if (!Number.isFinite(v)) fail("HANDLER_DATA_UNAVAILABLE", "Typed input contains a non-finite number.");
      return v;
    }
    if (typeof v === "boolean" || v === null) return v;
    if (Array.isArray(v)) {
      if (depth > 6) fail("HANDLER_DATA_UNAVAILABLE", "Typed input is nested too deeply.");
      if (v.length > 1000) fail("HANDLER_DATA_UNAVAILABLE", "Typed input is too large.");
      if (seen.has(v)) fail("HANDLER_DATA_UNAVAILABLE", "Typed input contains a cycle.");
      seen.add(v);
      const out: unknown[] = [];
      for (const el of v) out.push(scanAndClone(el, depth + 1, seen, pathKey, hintNorm));
      seen.delete(v);
      return out;
    }
    if (isRecord(v)) {
      if (depth > 6) fail("HANDLER_DATA_UNAVAILABLE", "Typed input is nested too deeply.");
      if (seen.has(v)) fail("HANDLER_DATA_UNAVAILABLE", "Typed input contains a cycle.");
      seen.add(v);
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v)) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") fail("SCOPE_DENIED", "Typed input contains a forbidden key.");
        if (k.trim() === "" || hasInvalidKeyChar(k)) fail("HANDLER_DATA_UNAVAILABLE", "Typed input contains an invalid key.");
        if (isSensitiveKey(k)) continue;
        if (isCommandKey(k)) fail("SCOPE_DENIED", "Typed input contains a forbidden command field.");
        out[k] = scanAndClone(v[k], depth + 1, seen, isPathKey(k), normKey(k));
      }
      seen.delete(v);
      return out;
    }
    return fail("HANDLER_DATA_UNAVAILABLE", "Typed input contains an unsupported value.");
  }
  function cloneLoose(v: unknown, depth: number, seen: Set<object>): unknown {
    if (typeof v === "string" || typeof v === "boolean" || v === null) return v;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (Array.isArray(v)) {
      if (depth > 8 || seen.has(v)) return null;
      seen.add(v);
      const out: unknown[] = [];
      for (const el of v) {
        const c = cloneLoose(el, depth + 1, seen);
        out.push(c === undefined ? null : c);
      }
      seen.delete(v);
      return out;
    }
    if (isRecord(v)) {
      if (depth > 8 || seen.has(v)) return undefined;
      seen.add(v);
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v)) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
        if (isSensitiveKey(k)) continue;
        const c = cloneLoose(v[k], depth + 1, seen);
        if (c !== undefined) out[k] = c;
      }
      seen.delete(v);
      return out;
    }
    return undefined;
  }
  function typeCategory(rawType: string): string {
    let t = rawType.trim().toLowerCase();
    if (t.endsWith("[]")) t = t.slice(0, t.length - 2).trim();
    t = t.replace(/[^a-z0-9]/g, "");
    if (t === "") fail("HANDLER_DATA_UNAVAILABLE", "Typed input has an invalid type.");
    const forbidden = new Set(["command", "cmd", "exec", "execute", "shell", "script", "interpreter", "executable", "spawn", "shellcommand"]);
    if (forbidden.has(t) || t.includes("command") || t.includes("shell") || t.includes("script") || t.includes("exec") || t.includes("interpreter") || t.includes("executable")) {
      fail("SCOPE_DENIED", "Typed input has a forbidden type.");
    }
    const map: Record<string, string> = {
      string: "string", str: "string", text: "string", char: "string", varchar: "string", nvarchar: "string", email: "string", phone: "string", name: "string", label: "string", description: "string",
      number: "number", numeric: "number", decimal: "number", float: "number", double: "number", amount: "number", money: "number", currency: "number", percent: "number", percentage: "number", ratio: "number", price: "number", cost: "number",
      int: "integer", integer: "integer", long: "integer", short: "integer", int64: "integer", int32: "integer", whole: "integer",
      boolean: "boolean", bool: "boolean", flag: "boolean",
      date: "date", datetime: "date", time: "date", timestamp: "date", day: "date",
      enum: "string", choice: "string",
      json: "object", object: "object", dict: "object", map: "object", record: "object", struct: "object",
      array: "array", list: "array", collection: "array",
      uuid: "identifier", guid: "identifier", id: "identifier", identifier: "identifier",
      url: "url", uri: "url", link: "url", href: "url",
      path: "path", filepath: "path", file: "path", filename: "path", directory: "path", dir: "path",
      any: "any", unknown: "any", mixed: "any", value: "any"
    };
    const mapped: string | undefined = map[t];
    if (mapped !== undefined) return mapped;
    if (/^[a-z][a-z0-9]{0,31}$/.test(t)) return "any";
    return fail("HANDLER_DATA_UNAVAILABLE", "Typed input has an unsupported type.");
  }
  function isIntString(s: string): boolean {
    const t = s.trim();
    if (t === "") return false;
    let i = 0;
    if (t.charAt(0) === "-" || t.charAt(0) === "+") i = 1;
    if (i >= t.length) return false;
    for (let j = i; j < t.length; j++) {
      const c = t.charCodeAt(j);
      if (c < 48 || c > 57) return false;
    }
    return true;
  }
  function isNumString(s: string): boolean {
    const t = s.trim();
    if (t === "") return false;
    if (t.includes("x") || t.includes("X") || t.includes("_") || t.includes(",")) return false;
    return Number.isFinite(Number(t));
  }
  function checkValueAgainstCategory(cat: string, val: unknown): void {
    if (cat === "any") return;
    if (cat === "string" || cat === "url" || cat === "path") {
      if (typeof val !== "string") fail("HANDLER_DATA_UNAVAILABLE", "Typed input value does not match its declared type.");
      return;
    }
    if (cat === "identifier") {
      if (typeof val === "string" || (typeof val === "number" && Number.isFinite(val))) return;
      fail("HANDLER_DATA_UNAVAILABLE", "Typed input value does not match its declared type.");
    }
    if (cat === "integer") {
      if (typeof val === "number" && Number.isInteger(val)) return;
      if (typeof val === "string" && isIntString(val)) return;
      fail("HANDLER_DATA_UNAVAILABLE", "Typed input value does not match its declared type.");
    }
    if (cat === "number") {
      if (typeof val === "number" && Number.isFinite(val)) return;
      if (typeof val === "string" && isNumString(val)) return;
      fail("HANDLER_DATA_UNAVAILABLE", "Typed input value does not match its declared type.");
    }
    if (cat === "boolean") {
      if (typeof val === "boolean") return;
      if (typeof val === "string" && /^(true|false)$/i.test(val.trim())) return;
      if (val === 0 || val === 1) return;
      fail("HANDLER_DATA_UNAVAILABLE", "Typed input value does not match its declared type.");
    }
    if (cat === "date") {
      if (typeof val === "string" && val.trim().length >= 4 && val.trim().length <= 40 && !Number.isNaN(Date.parse(val.trim()))) return;
      if (typeof val === "number" && Number.isFinite(val)) return;
      fail("HANDLER_DATA_UNAVAILABLE", "Typed input value does not match its declared type.");
    }
    if (cat === "array") {
      if (Array.isArray(val)) return;
      fail("HANDLER_DATA_UNAVAILABLE", "Typed input value does not match its declared type.");
    }
    if (cat === "object") {
      if (isRecord(val) || Array.isArray(val)) return;
      fail("HANDLER_DATA_UNAVAILABLE", "Typed input value does not match its declared type.");
    }
  }
  function handleRecord(el: unknown, fallbackName: string | undefined): unknown {
    if (!isRecord(el)) return scanAndClone(el, 0, new Set<object>(), false, "");
    const nameInfo = getCI(el, ["name", "field", "fieldName", "key", "id", "parameter", "param", "inputName"]);
    const typeInfo = getCI(el, ["type", "kind", "valueType", "dataType", "valueKind", "inputType"]);
    const valueInfo = getCI(el, ["value", "val"]);
    const isDescriptor = (valueInfo.found && (nameInfo.found || typeInfo.found)) || (nameInfo.found && typeInfo.found);
    const cloned = scanAndClone(el, 0, new Set<object>(), false, "") as Record<string, unknown>;
    if (!isDescriptor) {
      if (Object.keys(cloned).length === 0) fail("HANDLER_DATA_UNAVAILABLE", "Typed input record is empty.");
      return cloned;
    }
    const rawName: unknown = nameInfo.found ? nameInfo.value : fallbackName;
    if (typeof rawName !== "string" || rawName.trim() === "") fail("HANDLER_DATA_UNAVAILABLE", "Typed input record has no valid name.");
    const nameStr = rawName.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(nameStr)) fail("HANDLER_DATA_UNAVAILABLE", "Typed input record has an invalid name.");
    const nameNorm = normKey(nameStr);
    if (isCommandKey(nameStr)) fail("SCOPE_DENIED", "Typed input record refers to a forbidden command.");
    if (!valueInfo.found) fail("HANDLER_DATA_UNAVAILABLE", "Typed input record has no value.");
    const val: unknown = valueInfo.value;
    if (val === null || val === undefined) fail("HANDLER_DATA_UNAVAILABLE", "Typed input record has no value.");
    let cat = "any";
    if (typeInfo.found) {
      const rawType: unknown = typeInfo.value;
      if (typeof rawType !== "string" || rawType.trim() === "") fail("HANDLER_DATA_UNAVAILABLE", "Typed input record has an invalid type.");
      cat = typeCategory(rawType);
    }
    checkValueAgainstCategory(cat, val);
    if (typeof val === "string") {
      const effectivePathKey = cat === "path" || isPathKey(nameStr) || hintIsFileLike(nameNorm);
      checkString(val, effectivePathKey, nameNorm);
    }
    if (Object.keys(cloned).length === 0) fail("HANDLER_DATA_UNAVAILABLE", "Typed input record is empty.");
    return cloned;
  }
  function handleTyped(raw: unknown): unknown {
    if (Array.isArray(raw)) {
      if (raw.length === 0 || raw.length > 1000) fail("HANDLER_DATA_UNAVAILABLE", "Typed input records are missing or too large.");
      const out: unknown[] = [];
      for (const el of raw) {
        if (el === null || el === undefined) fail("HANDLER_DATA_UNAVAILABLE", "Typed input record is missing.");
        if (isRecord(el)) out.push(handleRecord(el, undefined));
        else out.push(scanAndClone(el, 0, new Set<object>(), false, ""));
      }
      return out;
    }
    if (isRecord(raw)) {
      const keys = Object.keys(raw);
      if (keys.length === 0 || keys.length > 1000) fail("HANDLER_DATA_UNAVAILABLE", "Typed input records are missing or too large.");
      const out: Record<string, unknown> = {};
      for (const k of keys) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") fail("SCOPE_DENIED", "Typed input contains a forbidden key.");
        if (k.trim() === "" || hasInvalidKeyChar(k)) fail("HANDLER_DATA_UNAVAILABLE", "Typed input contains an invalid key.");
        if (isSensitiveKey(k)) continue;
        if (isCommandKey(k)) fail("SCOPE_DENIED", "Typed input contains a forbidden command field.");
        const v: unknown = raw[k];
        if (isRecord(v)) out[k] = handleRecord(v, k);
        else out[k] = scanAndClone(v, 0, new Set<object>(), isPathKey(k), normKey(k));
      }
      if (Object.keys(out).length === 0) fail("HANDLER_DATA_UNAVAILABLE", "Typed input records are empty.");
      return out;
    }
    return fail("HANDLER_DATA_UNAVAILABLE", "Typed input records are missing or invalid.");
  }
  function asIdString(v: unknown, keys: string[]): string | undefined {
    if (typeof v === "string") return v;
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    if (isRecord(v)) {
      const info = getCI(v, keys);
      if (info.found) {
        const iv: unknown = info.value;
        if (typeof iv === "string") return iv;
        if (typeof iv === "number" && Number.isFinite(iv)) return String(iv);
      }
    }
    return undefined;
  }
  function validToken(t: string, maxLen: number, extra: string): boolean {
    if (t.length === 0 || t.length > maxLen) return false;
    if (hasBadControl(t)) return false;
    if (!/^[A-Za-z0-9]$/.test(t.charAt(0))) return false;
    if (t.includes("..") || t.includes("//") || t.includes(BS)) return false;
    if (t.includes(";") || t.includes("|") || t.includes("&") || t.includes("$") || t.includes("`") || t.includes("<") || t.includes(">")) return false;
    if (t.endsWith("/") || t.endsWith(".") || t.endsWith(":")) return false;
    for (let i = 0; i < t.length; i++) {
      const c = t.charAt(i);
      if (/^[A-Za-z0-9]$/.test(c)) continue;
      if (extra.includes(c)) continue;
      return false;
    }
    return true;
  }
  type ScopeBag = { actors: string[]; projects: string[]; versions: string[]; roles: string[]; generic: string[] };
  const actorKeySet = new Set(["actor", "actors", "account", "accounts", "principal", "principals", "allowedactors", "allowedaccounts", "authorizedactors", "authorizedaccounts", "users", "allowedusers", "members", "signers", "operators", "subject", "subjects", "identities", "identity", "requester", "caller", "serviceaccount", "serviceaccounts"]);
  const projectKeySet = new Set(["project", "projects", "projectid", "projectids", "allowedprojects", "authorizedprojects", "projectname", "repository", "repo"]);
  const versionKeySet = new Set(["version", "versions", "versionid", "versionids", "allowedversions", "authorizedversions"]);
  const roleKeySet = new Set(["role", "roles", "allowedroles", "authorizedroles"]);
  const genericKeySet = new Set(["scope", "scopes", "allowed", "authorized", "permissions", "permission"]);
  function addScopeValues(list: string[], v: unknown, prefer: string[], depth: number): void {
    if (depth > 5) return;
    if (typeof v === "string") {
      const parts = v.split(/[,;]+/);
      for (const p of parts) {
        const tt = p.trim();
        if (tt !== "") list.push(tt);
      }
      return;
    }
    if (typeof v === "number" && Number.isFinite(v)) {
      list.push(String(v));
      return;
    }
    if (Array.isArray(v)) {
      for (const el of v) addScopeValues(list, el, prefer, depth + 1);
      return;
    }
    if (isRecord(v)) {
      const s = asIdString(v, prefer);
      if (s !== undefined && s.trim() !== "") list.push(s.trim());
    }
  }
  function addGenericTokens(list: string[], v: unknown, depth: number, bag: ScopeBag): void {
    if (depth > 5) return;
    if (typeof v === "string") {
      const tt = v.trim();
      if (tt !== "") list.push(tt);
      return;
    }
    if (typeof v === "number" && Number.isFinite(v)) {
      list.push(String(v));
      return;
    }
    if (Array.isArray(v)) {
      for (const el of v) addGenericTokens(list, el, depth + 1, bag);
      return;
    }
    if (isRecord(v)) collectScope(v, depth + 1, bag);
  }
  function collectScope(obj: Record<string, unknown>, depth: number, bag: ScopeBag): void {
    if (depth > 4) return;
    for (const k of Object.keys(obj)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (isSensitiveKey(k)) continue;
      const nk = normKey(k);
      const val: unknown = obj[k];
      if (actorKeySet.has(nk)) addScopeValues(bag.actors, val, ["account", "actor", "principal", "user", "username", "id", "name", "email", "subject"], depth);
      else if (projectKeySet.has(nk)) addScopeValues(bag.projects, val, ["project", "projectId", "id", "name"], depth);
      else if (versionKeySet.has(nk)) addScopeValues(bag.versions, val, ["version", "versionId", "id", "name"], depth);
      else if (roleKeySet.has(nk)) addScopeValues(bag.roles, val, ["role", "id", "name"], depth);
      else if (genericKeySet.has(nk) || nk.includes("scope")) addGenericTokens(bag.generic, val, depth, bag);
      else if (isRecord(val)) {
        const kt = k.trim();
        if (kt !== "") bag.generic.push(kt);
        collectScope(val, depth + 1, bag);
      } else if (Array.isArray(val)) {
        const kt = k.trim();
        if (kt !== "") bag.generic.push(kt);
        for (const el of val) if (isRecord(el)) collectScope(el, depth + 1, bag);
      }
    }
  }
  function tokenMatches(token: string, value: string): boolean {
    if (token === "*" || token === value) return true;
    const segs = token.split(/[,;|:/@ ]+/).filter((x) => x !== "");
    if (segs.includes(value) || segs.includes("*")) return true;
    const vsegs = value.split(/[,;|:/@ ]+/).filter((x) => x !== "");
    return vsegs.includes(token);
  }
  function listMatches(list: string[], value: string): boolean {
    for (const t of list) if (tokenMatches(t, value)) return true;
    return false;
  }
  function rolesIntersect(scopeRoles: string[], actorRoles: string[]): boolean {
    for (const a of actorRoles) {
      for (const s of scopeRoles) {
        if (tokenMatches(s, a) || tokenMatches(a, s)) return true;
      }
    }
    return false;
  }
  function grantMatches(grant: unknown, actorStr: string, projectStr: string, versionStr: string, actorRoles: string[]): boolean {
    if (typeof grant === "string") {
      const t = grant.trim();
      if (t === "") return false;
      if (tokenMatches(t, actorStr) || tokenMatches(t, projectStr) || tokenMatches(t, versionStr)) return true;
      for (const r of actorRoles) if (tokenMatches(t, r) || tokenMatches(r, t)) return true;
      return false;
    }
    if (typeof grant === "number" && Number.isFinite(grant)) {
      const t = String(grant);
      return tokenMatches(t, actorStr) || tokenMatches(t, projectStr) || tokenMatches(t, versionStr);
    }
    if (isRecord(grant)) {
      const bag: ScopeBag = { actors: [], projects: [], versions: [], roles: [], generic: [] };
      collectScope(grant, 0, bag);
      if (bag.actors.length > 0 && !listMatches(bag.actors, actorStr)) return false;
      if (bag.projects.length > 0 && !listMatches(bag.projects, projectStr)) return false;
      if (bag.versions.length > 0 && !listMatches(bag.versions, versionStr)) return false;
      const hasExplicit = bag.actors.length > 0 || bag.projects.length > 0 || bag.versions.length > 0;
      if (hasExplicit) return true;
      if (bag.roles.length > 0 && rolesIntersect(bag.roles, actorRoles)) return true;
      if (bag.generic.length > 0) return bag.generic.some((gr) => tokenMatches(gr, actorStr) || tokenMatches(gr, projectStr) || tokenMatches(gr, versionStr));
      if (bag.roles.length > 0) return false;
      return true;
    }
    return false;
  }
  function scopeAllows(raw: unknown, actorStr: string, projectStr: string, versionStr: string, actorRoles: string[]): boolean {
    if (raw === true) return true;
    if (raw === false) return false;
    if (typeof raw === "string") {
      const tokens = raw.split(/[,; ]+/).map((x) => x.trim()).filter((x) => x !== "");
      if (tokens.length === 0) return false;
      for (const t of tokens) {
        if (tokenMatches(t, actorStr) || tokenMatches(t, projectStr) || tokenMatches(t, versionStr)) return true;
        for (const r of actorRoles) if (tokenMatches(t, r) || tokenMatches(r, t)) return true;
      }
      return false;
    }
    if (typeof raw === "number" && Number.isFinite(raw)) {
      const t = String(raw);
      return tokenMatches(t, actorStr) || tokenMatches(t, projectStr) || tokenMatches(t, versionStr);
    }
    if (Array.isArray(raw)) {
      if (raw.length === 0) return false;
      for (const el of raw) if (grantMatches(el, actorStr, projectStr, versionStr, actorRoles)) return true;
      return false;
    }
    if (isRecord(raw)) {
      const grantsInfo = getCI(raw, ["grants", "grant", "entries", "rules", "policies", "allows"]);
      if (grantsInfo.found && Array.isArray(grantsInfo.value) && grantsInfo.value.length > 0) {
        for (const g of grantsInfo.value) if (grantMatches(g, actorStr, projectStr, versionStr, actorRoles)) return true;
        return false;
      }
      const bag: ScopeBag = { actors: [], projects: [], versions: [], roles: [], generic: [] };
      collectScope(raw, 0, bag);
      if (bag.actors.length > 0 && !listMatches(bag.actors, actorStr)) return false;
      if (bag.projects.length > 0 && !listMatches(bag.projects, projectStr)) return false;
      if (bag.versions.length > 0 && !listMatches(bag.versions, versionStr)) return false;
      const hasExplicit = bag.actors.length > 0 || bag.projects.length > 0 || bag.versions.length > 0;
      if (hasExplicit) return true;
      if (bag.roles.length > 0 && rolesIntersect(bag.roles, actorRoles)) return true;
      if (bag.generic.length > 0) return bag.generic.some((gr) => tokenMatches(gr, actorStr) || tokenMatches(gr, projectStr) || tokenMatches(gr, versionStr));
      return false;
    }
    return false;
  }
  if (!isRecord(input)) fail("HANDLER_DATA_UNAVAILABLE", "Input data is unavailable.");
  const projectRaw: unknown = input.project;
  const versionRaw: unknown = input.version;
  const actorRaw: unknown = input.actor;
  const scopeRaw: unknown = input.authorizedScope;
  const correlationRaw: unknown = input.correlationId;
  const typedRaw: unknown = input.typedInputRecords;
  if (projectRaw === undefined || projectRaw === null) fail("HANDLER_DATA_UNAVAILABLE", "Project is missing.");
  if (versionRaw === undefined || versionRaw === null) fail("HANDLER_DATA_UNAVAILABLE", "Version is missing.");
  if (actorRaw === undefined || actorRaw === null) fail("HANDLER_DATA_UNAVAILABLE", "Actor is missing.");
  if (scopeRaw === undefined || scopeRaw === null) fail("SCOPE_DENIED", "Authorized scope is missing.");
  if (correlationRaw === undefined || correlationRaw === null) fail("HANDLER_DATA_UNAVAILABLE", "Correlation id is missing.");
  if (typedRaw === undefined || typedRaw === null) fail("HANDLER_DATA_UNAVAILABLE", "Typed input records are missing.");
  const projectParsed = asIdString(projectRaw, ["id", "name", "project", "projectId", "key"]);
  if (projectParsed === undefined) fail("HANDLER_DATA_UNAVAILABLE", "Project is invalid.");
  const projectId = projectParsed.trim();
  if (!validToken(projectId, 128, " ._:+-/")) fail("HANDLER_DATA_UNAVAILABLE", "Project is invalid.");
  const versionParsed = asIdString(versionRaw, ["version", "versionId", "id", "name", "value"]);
  if (versionParsed === undefined) fail("HANDLER_DATA_UNAVAILABLE", "Version is invalid.");
  const versionId = versionParsed.trim();
  if (!validToken(versionId, 64, " ._:+-/")) fail("HANDLER_DATA_UNAVAILABLE", "Version is invalid.");
  const actorParsed = asIdString(actorRaw, ["account", "actor", "principal", "user", "username", "id", "name", "email", "subject"]);
  if (actorParsed === undefined) fail("HANDLER_DATA_UNAVAILABLE", "Actor is invalid.");
  const actorAccount = actorParsed.trim();
  if (!validToken(actorAccount, 128, "._@:-")) fail("HANDLER_DATA_UNAVAILABLE", "Actor is invalid.");
  const actorRoles: string[] = [];
  if (isRecord(actorRaw)) {
    const roleInfo = getCI(actorRaw, ["role", "roles", "allowedRoles", "authorizedRoles"]);
    if (roleInfo.found) addScopeValues(actorRoles, roleInfo.value, ["role", "id", "name"], 0);
    const permInfo = getCI(actorRaw, ["scopes", "scope", "permissions", "permission"]);
    if (permInfo.found) addScopeValues(actorRoles, permInfo.value, ["scope", "id", "name", "value"], 0);
  }
  const correlationParsed = asIdString(correlationRaw, ["correlationId", "id", "value", "correlation"]);
  if (correlationParsed === undefined) fail("HANDLER_DATA_UNAVAILABLE", "Correlation id is invalid.");
  const correlationId = correlationParsed.trim();
  if (!validToken(correlationId, 128, "._:-")) fail("HANDLER_DATA_UNAVAILABLE", "Correlation id is invalid.");
  if (!scopeAllows(scopeRaw, actorAccount, projectId, versionId, actorRoles)) fail("SCOPE_DENIED", "Actor is outside the authorized scope.");
  const sanitizedTyped = handleTyped(typedRaw);
  const scopedRequest: Record<string, unknown> = {
    project: cloneLoose(projectRaw, 0, new Set<object>()),
    version: cloneLoose(versionRaw, 0, new Set<object>()),
    actor: cloneLoose(actorRaw, 0, new Set<object>()),
    authorizedScope: cloneLoose(scopeRaw, 0, new Set<object>()),
    correlationId: correlationId,
    typedInputRecords: sanitizedTyped
  };
  return { scopedRequest };
}