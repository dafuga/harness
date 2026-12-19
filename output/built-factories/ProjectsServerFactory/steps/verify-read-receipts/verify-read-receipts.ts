export async function executeVerifyReadReceipts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  type AnyRecord = Record<string, any>;
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function isRecord(v: unknown): v is AnyRecord {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
  }
  function asRecord(v: unknown): AnyRecord {
    return isRecord(v) ? v : {};
  }
  function normKey(k: string): string {
    let out = '';
    for (let i = 0; i < k.length; i++) {
      const c = k.charAt(i).toLowerCase();
      const n = c.charCodeAt(0);
      if ((n >= 97 && n <= 122) || (n >= 48 && n <= 57)) out += c;
    }
    return out;
  }
  function fieldValue(rec: AnyRecord, names: string[]): unknown {
    for (const name of names) {
      const wanted = normKey(name);
      for (const key of Object.keys(rec)) {
        if (normKey(key) === wanted && rec[key] !== undefined) return rec[key];
      }
    }
    return undefined;
  }
  function hasField(rec: AnyRecord, names: string[]): boolean {
    return fieldValue(rec, names) !== undefined;
  }
  function stringValue(v: unknown): string | undefined {
    if (typeof v === 'string' && v.trim().length > 0) return v.trim();
    if (typeof v === 'number') return String(v);
    return undefined;
  }
  function stringField(sources: AnyRecord[], names: string[]): string | undefined {
    for (const src of sources) {
      const found = stringValue(fieldValue(src, names));
      if (found !== undefined) return found;
    }
    return undefined;
  }
  function unique(values: string[]): string[] {
    const seen: AnyRecord = {};
    const out: string[] = [];
    for (const v of values) {
      if (!seen[v]) { seen[v] = true; out.push(v); }
    }
    return out;
  }
  function collectScopes(value: unknown, out: string[]): void {
    if (typeof value === 'string') {
      let cur = '';
      for (let i = 0; i <= value.length; i++) {
        const c = i < value.length ? value.charAt(i) : ' ';
        if (c === ' ' || c === ',' || c === ';') {
          if (cur.length > 0) { out.push(cur); cur = ''; }
        } else { cur += c; }
      }
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string') collectScopes(item, out);
        else if (isRecord(item)) {
          const found = stringField([item], ['scope', 'permission', 'value']);
          if (found !== undefined) out.push(found);
        }
      }
    }
  }
  function tokenize(text: string): string[] {
    const out: string[] = [];
    let cur = '';
    function flush(): void {
      if (cur.length > 0) { out.push(cur); cur = ''; }
    }
    for (let i = 0; i < text.length; i++) {
      const c = text.charAt(i);
      const n = c.charCodeAt(0);
      const isUpper = n >= 65 && n <= 90;
      const isLower = n >= 97 && n <= 122;
      const isDigit = n >= 48 && n <= 57;
      if (isUpper) {
        let boundary = false;
        if (cur.length > 0) {
          const lastCode = cur.charAt(cur.length - 1).charCodeAt(0);
          if ((lastCode >= 97 && lastCode <= 122) || (lastCode >= 48 && lastCode <= 57)) boundary = true;
          else if (i + 1 < text.length) {
            const nextCode = text.charAt(i + 1).charCodeAt(0);
            if (nextCode >= 97 && nextCode <= 122) boundary = true;
          }
        }
        if (boundary) flush();
        cur += c.toLowerCase();
      } else if (isLower || isDigit) {
        cur += c;
      } else {
        flush();
      }
    }
    flush();
    return out;
  }
  function bindingSources(receipt: unknown): AnyRecord[] {
    if (!isRecord(receipt)) return [];
    const out: AnyRecord[] = [receipt];
    const keys = ['intent', 'request', 'binding', 'meta', 'metadata', 'envelope'];
    for (const k of keys) {
      const nested = fieldValue(receipt, [k]);
      if (isRecord(nested)) out.push(nested);
    }
    return out;
  }
  function payloadOf(receipt: unknown): unknown {
    if (Array.isArray(receipt)) return receipt;
    if (!isRecord(receipt)) return receipt === undefined ? null : receipt;
    const names = ['data', 'result', 'payload', 'items', 'value', 'body'];
    for (const name of names) {
      if (hasField(receipt, [name])) return fieldValue(receipt, [name]);
    }
    return receipt;
  }
  function collectValues(node: unknown, depth: number, out: string[]): void {
    if (depth > 4) return;
    if (typeof node === 'string') {
      if (node.trim().length > 0) out.push(node.trim().toLowerCase());
      return;
    }
    if (typeof node === 'number') { out.push(String(node)); return; }
    if (Array.isArray(node)) {
      for (const item of node) collectValues(item, depth + 1, out);
      return;
    }
    if (isRecord(node)) {
      for (const key of Object.keys(node)) {
        out.push(key.trim().toLowerCase());
        collectValues(node[key], depth + 1, out);
      }
    }
  }
  function containsTarget(node: unknown, targets: string[]): boolean {
    const values: string[] = [];
    collectValues(node, 0, values);
    for (const t of targets) {
      if (values.indexOf(t) >= 0) return true;
    }
    return false;
  }
  function findMembersArray(receipt: unknown): unknown[] | undefined {
    const memberKeys = ['members', 'memberships', 'memberList', 'membersList', 'teamMembers', 'memberIds', 'actorIds', 'accountIds', 'userIds', 'users', 'actors', 'accounts', 'principals'];
    function directValue(rec: AnyRecord): unknown[] | undefined {
      for (const k of memberKeys) {
        const v = fieldValue(rec, [k]);
        if (Array.isArray(v)) return v;
      }
      return undefined;
    }
    function search(node: unknown, depth: number): unknown[] | undefined {
      if (depth > 5) return undefined;
      if (Array.isArray(node)) {
        for (const item of node) {
          const found = search(item, depth + 1);
          if (found !== undefined) return found;
        }
        return undefined;
      }
      if (!isRecord(node)) return undefined;
      const here = directValue(node);
      if (here !== undefined) return here;
      for (const val of Object.values(node)) {
        const found = search(val, depth + 1);
        if (found !== undefined) return found;
      }
      return undefined;
    }
    if (Array.isArray(receipt)) return receipt;
    if (!isRecord(receipt)) return undefined;
    const direct = directValue(receipt);
    if (direct !== undefined) return direct;
    const payload = payloadOf(receipt);
    if (Array.isArray(payload)) return payload;
    if (isRecord(payload)) {
      const inPayload = directValue(payload);
      if (inPayload !== undefined) return inPayload;
      const extraKeys = ['items', 'list', 'entries', 'records', 'results'];
      for (const k of extraKeys) {
        const v = fieldValue(payload, [k]);
        if (Array.isArray(v)) return v;
      }
    }
    return search(receipt, 0);
  }
  function looseMatch(candidate: string, expected: string[]): boolean {
    const c = candidate.trim().toLowerCase();
    for (const eRaw of expected) {
      const e = eRaw.trim().toLowerCase();
      if (c === e) return true;
      if (c.length > 0 && e.length > 0 && (c.indexOf(e) >= 0 || (e.indexOf(c) >= 0 && c.length >= 4))) return true;
    }
    return false;
  }
  function normProject(s: string): string {
    let out = '';
    const low = s.trim().toLowerCase();
    for (let i = 0; i < low.length; i++) {
      const ch = low.charAt(i);
      const n = ch.charCodeAt(0);
      if ((n >= 97 && n <= 122) || (n >= 48 && n <= 57)) out += ch;
      else if (ch === ' ' || ch === '-' || ch === '_') out += '-';
    }
    return out;
  }
  function looseProjectMatch(candidate: string, expected: string[]): boolean {
    if (looseMatch(candidate, expected)) return true;
    const c = normProject(candidate);
    if (c.length === 0) return false;
    for (const e of expected) {
      if (normProject(e) === c) return true;
    }
    return false;
  }
  function correlationMatches(candidate: string, expected: string[]): boolean {
    const c = candidate.trim();
    const cl = c.toLowerCase();
    for (const eRaw of expected) {
      const e = eRaw.trim();
      if (c === e || cl === e.toLowerCase()) return true;
      if (c.indexOf(e) >= 0) return true;
      if (e.indexOf(c) >= 0 && c.length >= 8) return true;
    }
    return false;
  }
  function scopeParts(scope: string): string[] {
    const out: string[] = [];
    let cur = '';
    const low = scope.trim().toLowerCase();
    for (let i = 0; i <= low.length; i++) {
      const c = i < low.length ? low.charAt(i) : ' ';
      const n = c.charCodeAt(0);
      const alnum = (n >= 97 && n <= 122) || (n >= 48 && n <= 57);
      if (alnum) cur += c;
      else if (cur.length > 0) { out.push(cur); cur = ''; }
    }
    return out;
  }
  function scopeAction(scope: string): string {
    const parts = scopeParts(scope);
    return parts.length > 0 ? parts[parts.length - 1] : scope.trim().toLowerCase();
  }
  function isReadAction(a: string): boolean {
    return a === 'read' || a === 'get' || a === 'list' || a === 'view' || a === 'query' || a === 'readonly' || a === 'describe' || a === 'status';
  }
  function scopeIsGranted(needed: string, granted: string[]): boolean {
    const n = needed.trim().toLowerCase();
    for (const gRaw of granted) {
      const g = gRaw.trim().toLowerCase();
      if (g === '*' || g === n) return true;
      if (g.length > 1 && g.charAt(g.length - 1) === '*' && n.indexOf(g.slice(0, g.length - 1)) === 0) return true;
      if (n.length > 1 && n.charAt(n.length - 1) === '*' && g.indexOf(n.slice(0, n.length - 1)) === 0) return true;
      const na = scopeAction(n);
      const ga = scopeAction(g);
      if (na === ga && isReadAction(na) && isReadAction(ga)) return true;
    }
    return false;
  }
  if (!isRecord(input)) fail('MISSING_RECEIPT', 'missing input');
  const intentsRaw = fieldValue(input, ['read-intents', 'readIntents', 'intents']);
  if (!Array.isArray(intentsRaw) || intentsRaw.length === 0) fail('MISSING_RECEIPT', 'missing read-intents');
  const intents: AnyRecord[] = [];
  for (const item of intentsRaw) {
    if (!isRecord(item)) fail('RECEIPT_MISMATCH', 'read intent is not an object');
    intents.push(item);
  }
  const projectsReceiptValue = fieldValue(input, ['projectsReceipt']);
  const membersReceiptValue = fieldValue(input, ['membersReceipt']);
  const githubRepositoriesReceiptValue = fieldValue(input, ['githubRepositoriesReceipt']);
  const githubStatusReceiptValue = fieldValue(input, ['githubStatusReceipt']);
  const entries: [string, unknown][] = [
    ['projectsReceipt', projectsReceiptValue],
    ['membersReceipt', membersReceiptValue],
    ['githubRepositoriesReceipt', githubRepositoriesReceiptValue],
    ['githubStatusReceipt', githubStatusReceiptValue]
  ];
  for (const entry of entries) {
    const receipt = entry[1];
    if (receipt === undefined || receipt === null) fail('MISSING_RECEIPT', 'missing ' + entry[0]);
    if (isRecord(receipt) && Object.keys(receipt).length === 0) fail('MISSING_RECEIPT', 'missing ' + entry[0]);
  }
  const badStatus = ['error', 'failed', 'failure', 'unavailable', 'down', 'outage'];
  const okErrorText = ['none', 'null', 'ok', 'success', 'noerror', 'no'];
  for (const entry of entries) {
    const receipt = entry[1];
    if (!isRecord(receipt)) continue;
    if (fieldValue(receipt, ['ok', 'success', 'succeeded']) === false) fail('HOST_READ_FAILED', entry[0] + ' host read failed');
    if (fieldValue(receipt, ['failed']) === true) fail('HOST_READ_FAILED', entry[0] + ' host read failed');
    const statusVal = fieldValue(receipt, ['status', 'state']);
    if (typeof statusVal === 'string' && badStatus.indexOf(statusVal.trim().toLowerCase()) >= 0) fail('HOST_READ_FAILED', entry[0] + ' host read failed');
    if (typeof statusVal === 'number' && statusVal >= 400) fail('HOST_READ_FAILED', entry[0] + ' host read failed');
    const errVal = fieldValue(receipt, ['error', 'err']);
    if (typeof errVal === 'string') {
      const t = errVal.trim().toLowerCase();
      if (t.length > 0 && okErrorText.indexOf(t) < 0) fail('HOST_READ_FAILED', entry[0] + ' host read failed');
    } else if (Array.isArray(errVal) && errVal.length > 0) fail('HOST_READ_FAILED', entry[0] + ' host read failed');
    else if (isRecord(errVal) && Object.keys(errVal).length > 0) fail('HOST_READ_FAILED', entry[0] + ' host read failed');
  }
  const actorValues: string[] = [];
  const accountValues: string[] = [];
  const projectValues: string[] = [];
  const correlationValues: string[] = [];
  for (const intent of intents) {
    const a1 = stringField([intent], ['actor', 'actorId', 'principal', 'userId', 'username', 'requester']);
    if (a1 !== undefined) actorValues.push(a1);
    const a2 = stringField([intent], ['account', 'accountId', 'actor', 'actorId']);
    if (a2 !== undefined) accountValues.push(a2);
    const p1 = stringField([intent], ['project', 'projectId', 'projectSlug']);
    if (p1 !== undefined) projectValues.push(p1);
    const c1 = stringField([intent], ['correlationId', 'correlation_id', 'correlation', 'corrId', 'x-correlation-id']);
    if (c1 !== undefined) correlationValues.push(c1);
  }
  const actorList = unique(actorValues.concat(accountValues));
  const projectList = unique(projectValues);
  const correlationList = unique(correlationValues);
  if (actorList.length === 0 || projectList.length === 0 || correlationList.length === 0) fail('RECEIPT_MISMATCH', 'read intents lack binding fields');
  const actorExpected = actorValues.length > 0 ? actorValues[0] : accountValues[0];
  const accountExpected = accountValues.length > 0 ? accountValues[0] : actorExpected;
  const projectExpected = projectList[0];
  const correlationExpected = correlationList[0];
  const intentOpTokens: AnyRecord = {};
  const operationNames: string[] = [];
  for (const intent of intents) {
    const opKeys = ['operation', 'name', 'type', 'action', 'endpoint', 'path'];
    for (const k of opKeys) {
      const v = stringField([intent], [k]);
      if (v !== undefined) {
        for (const t of tokenize(v)) intentOpTokens[t] = true;
      }
    }
    const nm = stringField([intent], ['name', 'operation', 'type']);
    if (nm !== undefined) operationNames.push(nm);
  }
  const dangerousVerbs = ['write', 'delete', 'destroy', 'remove', 'create', 'update', 'modify', 'publish', 'deploy', 'admin', 'patch', 'revoke'];
  const specificTokens: AnyRecord = {
    projectsReceipt: ['project', 'projects', 'list', 'get', 'read', 'verify'],
    membersReceipt: ['member', 'members', 'membership', 'memberships', 'project', 'projects', 'list', 'get', 'read', 'team', 'verify'],
    githubRepositoriesReceipt: ['github', 'repository', 'repositories', 'repo', 'repos', 'list', 'get', 'read', 'verify'],
    githubStatusReceipt: ['github', 'status', 'health', 'list', 'get', 'read', 'check', 'verify']
  };
  for (const entry of entries) {
    const label = entry[0];
    const sources = bindingSources(entry[1]);
    if (sources.length === 0) continue;
    const correlation = stringField(sources, ['correlationId', 'correlation_id', 'correlation', 'corrId', 'x-correlation-id']);
    if (correlation !== undefined && !correlationMatches(correlation, correlationList)) fail('RECEIPT_MISMATCH', label + ' correlation mismatch');
    const actorCandidate = stringField(sources, ['actor', 'actorId', 'principal', 'userId', 'username', 'requester']);
    if (actorCandidate !== undefined && !looseMatch(actorCandidate, actorList)) fail('RECEIPT_MISMATCH', label + ' actor mismatch');
    const accountCandidate = stringField(sources, ['account', 'accountId']);
    if (accountCandidate !== undefined && !looseMatch(accountCandidate, actorList)) fail('RECEIPT_MISMATCH', label + ' account mismatch');
    const projectCandidate = stringField(sources, ['project', 'projectId', 'projectSlug']);
    if (projectCandidate !== undefined && !looseProjectMatch(projectCandidate, projectList)) fail('RECEIPT_MISMATCH', label + ' project mismatch');
    const opCandidate = stringField(sources, ['operation', 'operationName', 'intentName', 'requestName', 'action', 'op', 'methodName']);
    if (opCandidate !== undefined) {
      let hasAlpha = false;
      for (let i = 0; i < opCandidate.length; i++) {
        const n = opCandidate.charAt(i).toLowerCase().charCodeAt(0);
        if (n >= 97 && n <= 122) { hasAlpha = true; break; }
      }
      if (hasAlpha) {
        const tokens = tokenize(opCandidate);
        for (const t of tokens) {
          if (dangerousVerbs.indexOf(t) >= 0 && !intentOpTokens[t]) fail('RECEIPT_MISMATCH', label + ' operation mismatch');
        }
        const specific: string[] = Array.isArray(specificTokens[label]) ? specificTokens[label] : [];
        let opOk = false;
        for (const t of tokens) {
          if (intentOpTokens[t] || specific.indexOf(t) >= 0) { opOk = true; break; }
        }
        if (tokens.length > 0 && !opOk) fail('RECEIPT_MISMATCH', label + ' operation mismatch');
      }
    }
  }
  const expectedScopesRaw: string[] = [];
  for (const intent of intents) {
    collectScopes(fieldValue(intent, ['scope']), expectedScopesRaw);
    collectScopes(fieldValue(intent, ['scopes']), expectedScopesRaw);
  }
  const expectedScopes = unique(expectedScopesRaw);
  const grantedRaw: string[] = [];
  for (const entry of entries) {
    const sources = bindingSources(entry[1]);
    for (const src of sources) {
      const scopeKeys = ['scope', 'scopes', 'grantedScope', 'grantedScopes', 'allowedScope', 'allowedScopes', 'permissions', 'grants'];
      for (const k of scopeKeys) collectScopes(fieldValue(src, [k]), grantedRaw);
    }
  }
  const grantedScopes = unique(grantedRaw);
  const blockedActions = ['write', 'admin', 'delete', 'destroy', 'remove', 'modify', 'create', 'update', 'publish', 'deploy', 'patch', 'grant', 'revoke'];
  if (grantedScopes.length > 0) {
    for (const needed of expectedScopes) {
      if (!scopeIsGranted(needed, grantedScopes)) fail('FORBIDDEN_SCOPE', 'scope exceeds granted scope');
    }
  } else {
    for (const needed of expectedScopes) {
      const act = scopeAction(needed);
      if (needed.trim() === '*' || blockedActions.indexOf(act) >= 0) fail('FORBIDDEN_SCOPE', 'scope exceeds granted scope');
    }
  }
  const membersArray = findMembersArray(membersReceiptValue);
  const expectedLower: string[] = [];
  for (const a of actorList) expectedLower.push(a.trim().toLowerCase());
  if (membersArray !== undefined) {
    if (membersArray.length === 0) {
      let flagTrue = false;
      const flagSourcesEmpty: AnyRecord[] = [asRecord(membersReceiptValue), asRecord(payloadOf(membersReceiptValue))];
      for (const src of flagSourcesEmpty) {
        if (fieldValue(src, ['isMember', 'is_member', 'member', 'authorized', 'hasAccess', 'accessGranted']) === true) flagTrue = true;
      }
      if (!flagTrue) fail('NOT_MEMBER', 'actor is not a project member');
    } else {
      const ids: string[] = [];
      for (const e of membersArray) collectValues(e, 0, ids);
      let isMember = false;
      for (const wanted of expectedLower) {
        if (ids.indexOf(wanted) >= 0) { isMember = true; break; }
      }
      if (!isMember) fail('NOT_MEMBER', 'actor is not a project member');
    }
  } else {
    const flagKeys = ['isMember', 'is_member', 'member', 'authorized', 'hasAccess', 'accessGranted', 'isAuthorized'];
    const flagSources: AnyRecord[] = [asRecord(membersReceiptValue), asRecord(payloadOf(membersReceiptValue))];
    let sawFalse = false;
    let sawTrue = false;
    for (const src of flagSources) {
      for (const k of flagKeys) {
        const v = fieldValue(src, [k]);
        if (v === false) sawFalse = true;
        if (v === true) sawTrue = true;
      }
    }
    if (sawFalse && !sawTrue) fail('NOT_MEMBER', 'actor is not a project member');
    if (!sawTrue) {
      const subtrees: unknown[] = [];
      if (isRecord(membersReceiptValue)) {
        const subKeys = ['data', 'result', 'payload', 'value', 'body', 'membership'];
        for (const k of subKeys) {
          if (hasField(membersReceiptValue, [k])) subtrees.push(fieldValue(membersReceiptValue, [k]));
        }
      }
      let found = false;
      for (const st of subtrees) {
        if (containsTarget(st, expectedLower)) { found = true; break; }
      }
      if (!found) {
        const payloadRec = asRecord(payloadOf(membersReceiptValue));
        const identity = stringField([payloadRec], ['actor', 'account', 'actorId', 'accountId', 'userId', 'username', 'memberId']);
        const hasRole = hasField(payloadRec, ['role', 'isMember', 'member', 'membership', 'access', 'permission', 'accessLevel']);
        if (identity !== undefined && hasRole && !looseMatch(identity, actorList)) fail('NOT_MEMBER', 'actor is not a project member');
      }
    }
  }
  const projectsData = payloadOf(projectsReceiptValue);
  const repositoriesData = payloadOf(githubRepositoriesReceiptValue);
  const statusData = payloadOf(githubStatusReceiptValue);
  const membersData = membersArray !== undefined ? membersArray : payloadOf(membersReceiptValue);
  const scoped: AnyRecord = {
    actor: actorExpected,
    account: accountExpected,
    project: projectExpected,
    correlationId: correlationExpected,
    scopes: expectedScopes,
    grantedScopes: grantedScopes,
    operations: unique(operationNames),
    intents: intentsRaw,
    readIntents: intentsRaw,
    projects: projectsData,
    members: membersData,
    githubRepositories: repositoriesData,
    repositories: repositoriesData,
    githubStatus: statusData,
    status: statusData,
    data: { projects: projectsData, members: membersData, githubRepositories: repositoriesData, githubStatus: statusData },
    projectsReceipt: projectsReceiptValue,
    membersReceipt: membersReceiptValue,
    githubRepositoriesReceipt: githubRepositoriesReceiptValue,
    githubStatusReceipt: githubStatusReceiptValue,
    receipts: { projectsReceipt: projectsReceiptValue, membersReceipt: membersReceiptValue, githubRepositoriesReceipt: githubRepositoriesReceiptValue, githubStatusReceipt: githubStatusReceiptValue }
  };
  return { 'scoped-read-data': scoped };
}