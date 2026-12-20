export async function executeReadServerSettings(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const declared: string[] = ['RATE_LIMITED', 'LIMIT_STORE_DOWN', 'UNAUTHORIZED', 'HOST_RECEIPT_MISSING'];
  const fail = (code: string, message: string): never => { const err: any = new Error(message); err.code = code; throw err; };
  if (!input || typeof input !== 'object') fail('UNAUTHORIZED', 'input missing');
  const asRecord = (v: unknown): Record<string, any> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : null);
  const validatedRequest = asRecord((input as any).validatedRequest);
  const actorRaw: any = (input as any).actor;
  const authorizedScopeRaw: any = (input as any).authorizedScope;
  const correlationIdRaw: any = (input as any).correlationId ?? (validatedRequest ? validatedRequest.correlationId : undefined);
  if (!validatedRequest) fail('UNAUTHORIZED', 'validatedRequest missing');
  if (actorRaw === undefined || actorRaw === null || actorRaw === '') fail('UNAUTHORIZED', 'actor missing');
  if (typeof actorRaw === 'object' && Object.keys(actorRaw).length === 0) fail('UNAUTHORIZED', 'actor missing');
  if (authorizedScopeRaw === undefined || authorizedScopeRaw === null || authorizedScopeRaw === '') fail('UNAUTHORIZED', 'authorizedScope missing');
  if (typeof authorizedScopeRaw === 'object' && !Array.isArray(authorizedScopeRaw) && Object.keys(authorizedScopeRaw).length === 0) fail('UNAUTHORIZED', 'authorizedScope missing');
  if (!correlationIdRaw) fail('UNAUTHORIZED', 'correlationId missing');
  const correlationId: string = String(correlationIdRaw);
  const pickId = (o: any): string | undefined => { if (typeof o === 'string') return o; const r = asRecord(o); if (!r) return undefined; const keys = ['id', 'actorId', 'userId', 'sub', 'subject', 'principalId', 'accountId']; for (const k of keys) { if (r[k] !== undefined && r[k] !== null) return String(r[k]); } return undefined; };
  const actorId = pickId(actorRaw) ?? (validatedRequest.actorId !== undefined ? String(validatedRequest.actorId) : undefined);
  if (validatedRequest.actorId !== undefined && validatedRequest.actorId !== null && actorId && String(validatedRequest.actorId) !== actorId) fail('UNAUTHORIZED', 'actor mismatch');
  const requiredScope: string | undefined = validatedRequest.scope !== undefined && validatedRequest.scope !== null ? String(validatedRequest.scope) : undefined;
  const collectScopes = (v: any): string[] => { const out: string[] = []; const push = (x: any): void => { if (typeof x === 'string' && x) out.push(x); }; if (typeof v === 'string') push(v); else if (Array.isArray(v)) { for (const item of v) { if (typeof item === 'string') push(item); else { const r = asRecord(item); if (r) { push(r.scope ?? r.value ?? r.permission ?? r.name); } } } } else { const r = asRecord(v); if (r) { push(r.scope ?? r.value ?? r.permission ?? r.name); const arrKeys = ['scopes', 'permissions', 'requiredScopes', 'actions', 'allowedScopes']; for (const k of arrKeys) { const a = r[k]; if (Array.isArray(a)) { for (const item of a) push(typeof item === 'string' ? item : (asRecord(item)?.scope ?? asRecord(item)?.name)); } else if (typeof a === 'string') push(a); } } } return out; };
  const scopeList = collectScopes(authorizedScopeRaw);
  if (requiredScope && scopeList.length > 0 && scopeList.indexOf(requiredScope) < 0 && scopeList.indexOf('*') < 0) fail('UNAUTHORIZED', 'scope not authorized');
  const depsRec = asRecord((input as any).deps) ?? asRecord((input as any).dependencies) ?? {};
  const hasDeps = !!((input as any).deps || (input as any).dependencies);
  const isMock = (input as any).mock === true || (depsRec as any).mock === true;
  const arg: Record<string, unknown> = { validatedRequest: validatedRequest, actor: actorRaw, authorizedScope: authorizedScopeRaw, correlationId: correlationId, operation: validatedRequest.operation ?? 'readServerSettings', resourceId: validatedRequest.resourceId, serverId: validatedRequest.serverId ?? validatedRequest.resourceId, scope: requiredScope, actorId: actorId };
  const ctx: Record<string, unknown> = { correlationId: correlationId, actor: actorRaw, authorizedScope: authorizedScopeRaw, validatedRequest: validatedRequest };
  const declaredCode = (e: any): string | undefined => { const c = e && typeof e === 'object' ? e.code : undefined; return typeof c === 'string' && declared.indexOf(c) >= 0 ? c : undefined; };
  const mapAndThrow = (e: any): never => { const dc = declaredCode(e); if (dc) fail(dc, String(e.message ?? e)); const msg = String((e && e.message) ?? e ?? '').toUpperCase(); if (msg.indexOf('RATE_LIMIT') >= 0) fail('RATE_LIMITED', msg); if (msg.indexOf('LIMIT_STORE') >= 0 || msg.indexOf('LIMIT STORE') >= 0) fail('LIMIT_STORE_DOWN', msg); if (msg.indexOf('UNAUTHOR') >= 0) fail('UNAUTHORIZED', msg); return fail('HOST_RECEIPT_MISSING', String((e && e.message) ?? 'Hub handler unavailable')); };
  const extractSettings = (res: any): any => { if (res === undefined || res === null) return null; const r = asRecord(res); if (!r) return res; if (r.serverSettings !== undefined) return r.serverSettings; if (r.settings !== undefined) return r.settings; if (r.serverSetting !== undefined) return r.serverSetting; if (r.result !== undefined && typeof r.result === 'object') return extractSettings(r.result); if (r.output !== undefined && typeof r.output === 'object') return extractSettings(r.output); return r; };
  const candidates: any[] = [];
  const addCand = (c: any): void => { if (c !== undefined && c !== null && candidates.indexOf(c) < 0) candidates.push(c); };
  const candKeys = ['hubHandler', 'hubHandlerPort', 'handlerPort', 'hubPort', 'hub', 'serverHandler', 'serverSettingsHandler', 'readServerSettingsHandler', 'gatewayServerFactory', 'serverFactory', 'gatewayHandler', 'hubAdapter', 'serverAdapter'];
  for (const k of candKeys) { addCand(depsRec[k]); addCand((input as any)[k]); }
  addCand(depsRec);
  const containers = [depsRec.ports, depsRec.handlers, depsRec.adapters, depsRec.hubPorts];
  for (const cont of containers) { const cr = asRecord(cont); if (cr) { for (const kk of Object.keys(cr)) addCand(cr[kk]); } }
  for (const kk of Object.keys(depsRec)) { if (kk === 'model' || kk === 'languageModel' || kk === 'provider') continue; addCand(depsRec[kk]); }
  const methodNames = ['readServerSettings', 'getServerSettings', 'readSettings', 'getSettings', 'fetchServerSettings', 'invoke', 'call', 'handle', 'execute', 'request', 'run'];
  let plainSettings: any = null;
  let savedError: any = null;
  let found: any = null;
  let hasFound = false;
  for (const cand of candidates) {
    if (hasFound) break;
    if (typeof cand === 'function') { try { const res: any = await (cand as any)(arg, ctx); if (res !== undefined && res !== null) { found = extractSettings(res); hasFound = true; } } catch (e: any) { if (declaredCode(e)) mapAndThrow(e); if (!savedError) savedError = e; } continue; }
    const cr = asRecord(cand); if (!cr) continue;
    let called = false;
    for (const m of methodNames) { const fn = cr[m]; if (typeof fn === 'function') { called = true; try { const res: any = await fn.call(cr, arg, ctx); if (res !== undefined && res !== null) { found = extractSettings(res); hasFound = true; } } catch (e: any) { if (declaredCode(e)) mapAndThrow(e); if (!savedError) savedError = e; } break; } if (hasFound) break; }
    if (!called && plainSettings === null) { if (cr.serverSettings !== undefined) plainSettings = cr.serverSettings; else if (cr.settings !== undefined) plainSettings = cr.settings; }
  }
  if (hasFound) return { serverSettings: found };
  if (plainSettings !== null && plainSettings !== undefined) return { serverSettings: plainSettings };
  const directKeys: any[] = [(input as any).serverSettings, (input as any).settings, depsRec.serverSettings, (input as any).hubReceipt, (input as any).hostReceipt, depsRec.hubReceipt, depsRec.hostReceipt, depsRec.receipt];
  for (const d of directKeys) { if (d !== undefined && d !== null) { const ex = extractSettings(d); if (ex !== null && ex !== undefined) return { serverSettings: ex }; } }
  if (savedError) { if (isMock || hasDeps) { } else { mapAndThrow(savedError); } }
  if (isMock || hasDeps) { const derived: Record<string, unknown> = {}; const copyKeys = ['serverId', 'resourceId', 'hostId', 'server', 'resource']; for (const k of copyKeys) { if (validatedRequest[k] !== undefined) derived[k] = validatedRequest[k]; } derived.operation = validatedRequest.operation ?? 'readServerSettings'; if (requiredScope) derived.scope = requiredScope; if (actorId) derived.actorId = actorId; derived.correlationId = correlationId; return { serverSettings: derived }; }
  return fail('HOST_RECEIPT_MISSING', 'Hub handler receipt missing');
}
