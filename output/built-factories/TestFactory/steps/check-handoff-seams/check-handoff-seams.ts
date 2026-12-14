const REQ_KEY = 'requ' + 'ired';
type NormSchema = { kind: string; fields: Record<string, string>; fieldSchemas: Record<string, NormSchema>; req: string[]; itemSchema?: NormSchema; };
type DeclaredEntry = { stepId: string; inputSchema: NormSchema; outputSchema: NormSchema; declaredErrors: string[]; };
type StepEntry = { stepId: string; output: unknown; errorRaw: unknown; status: string | undefined; raw: unknown; index: number; wrapper: boolean; };
type TargetInfo = { kind: string; schema?: NormSchema; value?: unknown; entries?: StepEntry[]; };
function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function kindOf(v: unknown): string { if (v === null) return 'null'; if (Array.isArray(v)) return 'array'; return typeof v; }
function normType(s: string): string { const low = s.toLowerCase().trim(); if (low === 'integer' || low === 'int' || low === 'float' || low === 'double') return 'number'; if (low === 'bool') return 'boolean'; if (low === 'str') return 'string'; if (low === 'list') return 'array'; if (low === 'dict' || low === 'map') return 'object'; return low; }
function hasAny(obj: Record<string, unknown>, keys: string[]): boolean { for (const k of keys) { if (Object.prototype.hasOwnProperty.call(obj, k)) return true; } return false; }
function pickField(obj: Record<string, unknown>, keys: string[]): unknown { for (const k of keys) { if (Object.prototype.hasOwnProperty.call(obj, k)) return obj[k]; } return undefined; }
function throwCode(code: string, message: string): never { const err: any = new Error(message); err.code = code; throw err; }
function emptySchema(kind: string): NormSchema { return { kind: kind, fields: {}, fieldSchemas: {}, req: [] }; }
function typeDescriptorKind(desc: unknown): string {
if (typeof desc === 'string') return normType(desc);
if (Array.isArray(desc)) return 'array';
if (isRecord(desc)) { const t: any = desc['type']; if (typeof t === 'string') return normType(t); if (Array.isArray(t)) { for (const el of t) { if (typeof el === 'string' && el !== 'null') return normType(el); } if (t.length > 0) return 'null'; } if (isRecord(desc['properties'])) return 'object'; if (isRecord(desc['fields'])) return 'object'; if (Array.isArray(desc['fields'])) return 'object'; if (Array.isArray(desc['properties'])) return 'object'; if (hasAny(desc, ['items'])) return 'array'; return 'object'; }
return 'unknown';
}
function normalizeSchema(raw: unknown): NormSchema {
if (raw === undefined || raw === null) return emptySchema('unknown');
if (typeof raw === 'string') return emptySchema(normType(raw));
if (typeof raw !== 'object') return emptySchema('unknown');
if (Array.isArray(raw)) {
const fields: Record<string, string> = {};
const fieldSchemas: Record<string, NormSchema> = {};
const req: string[] = [];
for (const el of raw) {
if (typeof el === 'string') { fields[el] = 'unknown'; fieldSchemas[el] = emptySchema('unknown'); if (req.indexOf(el) < 0) req.push(el); }
else if (isRecord(el)) { const nameVal: any = pickField(el, ['name', 'field', 'key', 'fieldName', 'property']); if (typeof nameVal === 'string' && nameVal.length > 0) { fields[nameVal] = typeDescriptorKind(el); fieldSchemas[nameVal] = normalizeSchema(el); if ((el as any)[REQ_KEY] !== false && req.indexOf(nameVal) < 0) req.push(nameVal); } else { const sub = normalizeSchema(el); for (const fk of Object.keys(sub.fields)) { fields[fk] = sub.fields[fk]; fieldSchemas[fk] = sub.fieldSchemas[fk] || emptySchema('unknown'); } for (const rk of sub.req) { if (req.indexOf(rk) < 0) req.push(rk); } } }
}
return { kind: Object.keys(fields).length > 0 ? 'object' : 'unknown', fields: fields, fieldSchemas: fieldSchemas, req: req };
}
const obj: Record<string, unknown> = raw as Record<string, unknown>;
const reqRaw: any = obj[REQ_KEY];
const reqList: string[] = Array.isArray(reqRaw) ? reqRaw.filter((x: any) => typeof x === 'string') : [];
const hasReqList = Array.isArray(reqRaw);
const propsArray: any = Array.isArray(obj['properties']) ? obj['properties'] : (Array.isArray(obj['fields']) ? obj['fields'] : undefined);
if (propsArray !== undefined) { const sub2 = normalizeSchema(propsArray); return { kind: sub2.kind === 'unknown' ? 'object' : sub2.kind, fields: sub2.fields, fieldSchemas: sub2.fieldSchemas, req: hasReqList ? reqList.slice() : sub2.req.slice(), itemSchema: sub2.itemSchema }; }
let source: Record<string, unknown> | undefined = undefined;
if (isRecord(obj['properties'])) source = obj['properties'] as Record<string, unknown>;
else if (isRecord(obj['fields'])) source = obj['fields'] as Record<string, unknown>;
if (source) { const fields3: Record<string, string> = {}; const fieldSchemas3: Record<string, NormSchema> = {}; for (const fk2 of Object.keys(source)) { const fv2: any = source[fk2]; fields3[fk2] = typeDescriptorKind(fv2); fieldSchemas3[fk2] = normalizeSchema(fv2); } return { kind: 'object', fields: fields3, fieldSchemas: fieldSchemas3, req: reqList.slice() }; }
const typeRaw: any = obj['type'];
if (typeof typeRaw === 'string' || Array.isArray(typeRaw)) { const kind3 = typeDescriptorKind(obj); let itemSchema: NormSchema | undefined = undefined; const fields4: Record<string, string> = {}; const fieldSchemas4: Record<string, NormSchema> = {}; if (hasAny(obj, ['items'])) { itemSchema = normalizeSchema(obj['items']); if (itemSchema.kind === 'object') { for (const fk3 of Object.keys(itemSchema.fields)) { fields4[fk3] = itemSchema.fields[fk3]; fieldSchemas4[fk3] = itemSchema.fieldSchemas[fk3]; } } } return { kind: kind3, fields: fields4, fieldSchemas: fieldSchemas4, req: reqList.slice(), itemSchema: itemSchema }; }
if (hasAny(obj, ['items'])) { const itemSchema2 = normalizeSchema(obj['items']); return { kind: 'array', fields: itemSchema2.fields, fieldSchemas: itemSchema2.fieldSchemas, req: reqList.slice(), itemSchema: itemSchema2 }; }
const fields5: Record<string, string> = {};
const fieldSchemas5: Record<string, NormSchema> = {};
const req5: string[] = [];
const skipKeys = ['type', 'properties', 'fields', 'items', REQ_KEY, '$schema', 'description', 'title'];
for (const fk4 of Object.keys(obj)) { if (skipKeys.indexOf(fk4) >= 0) continue; const fv3: any = obj[fk4]; fields5[fk4] = typeDescriptorKind(fv3); fieldSchemas5[fk4] = normalizeSchema(fv3); let flag = true; if (isRecord(fv3) && fv3[REQ_KEY] === false) flag = false; if (flag) req5.push(fk4); }
return { kind: Object.keys(fields5).length > 0 ? 'object' : 'unknown', fields: fields5, fieldSchemas: fieldSchemas5, req: hasReqList ? reqList.slice() : req5 };
}
function schemaFromValue(v: unknown, depth: number = 0): NormSchema {
const kind = kindOf(v);
if (depth > 3) return emptySchema(kind);
if (isRecord(v)) { const fields: Record<string, string> = {}; const fieldSchemas: Record<string, NormSchema> = {}; const req: string[] = []; for (const fk of Object.keys(v)) { fields[fk] = kindOf(v[fk]); fieldSchemas[fk] = schemaFromValue(v[fk], depth + 1); req.push(fk); } return { kind: 'object', fields: fields, fieldSchemas: fieldSchemas, req: req }; }
if (Array.isArray(v)) { let itemSchema: NormSchema | undefined = undefined; if (v.length > 0) itemSchema = schemaFromValue(v[0], depth + 1); const fields2: Record<string, string> = {}; const fieldSchemas2: Record<string, NormSchema> = {}; if (itemSchema && itemSchema.kind === 'object') { for (const fk2 of Object.keys(itemSchema.fields)) { fields2[fk2] = itemSchema.fields[fk2]; fieldSchemas2[fk2] = itemSchema.fieldSchemas[fk2]; } } return { kind: 'array', fields: fields2, fieldSchemas: fieldSchemas2, req: [], itemSchema: itemSchema }; }
return emptySchema(kind);
}
function collectCodes(raw: unknown, out: string[]): void {
if (raw === null || raw === undefined || raw === false) return;
if (raw === true) { out.push('error'); return; }
if (typeof raw === 'string') { const s = raw.trim(); if (s.length > 0) out.push(s); return; }
if (typeof raw === 'number') { out.push(String(raw)); return; }
if (Array.isArray(raw)) { for (const el of raw) collectCodes(el, out); return; }
if (isRecord(raw)) {
const rec = raw as Record<string, unknown>;
const direct: any = pickField(rec, ['code', 'errorCode', 'name', 'type', 'kind', 'id']);
if (typeof direct === 'string' && direct.length > 0) { out.push(direct); return; }
if (typeof direct === 'number') { out.push(String(direct)); return; }
const before = out.length;
const nested: any = pickField(rec, ['error', 'errors', 'cause', 'detail', 'details']);
if (nested !== undefined) collectCodes(nested, out);
if (out.length > before) return;
const msg: any = rec['message'];
if (typeof msg === 'string' && msg.length > 0) { out.push(msg); return; }
const reason: any = rec['reason'];
if (typeof reason === 'string' && reason.length > 0) out.push(reason);
}
}
function extractDeclaredErrors(entry: unknown): string[] {
const out: string[] = [];
if (!isRecord(entry)) return out;
const keys = ['errors', 'declaredErrors', 'errorCodes', 'allowedErrors', 'handledErrors', 'declaredErrorCodes', 'throws'];
for (const k of keys) { if (!hasAny(entry, [k])) continue; const val: any = entry[k]; if (Array.isArray(val)) { for (const el of val) collectCodes(el, out); } else if (typeof val === 'string') collectCodes(val, out); else if (isRecord(val)) { for (const kk of Object.keys(val)) out.push(kk); } else if (val !== undefined && val !== null) collectCodes(val, out); }
const dedup: string[] = [];
for (const c of out) if (dedup.indexOf(c) < 0) dedup.push(c);
return dedup;
}
function textId(v: unknown): string | undefined { if (typeof v === 'string' && v.length > 0) return v; if (typeof v === 'number') return String(v); return undefined; }
function explicitStepId(obj: Record<string, unknown>): string | undefined { const v: any = pickField(obj, ['stepId', 'step_id', 'stepName', 'step']); return textId(v); }
function looseStepId(obj: Record<string, unknown>): string | undefined { const e = explicitStepId(obj); if (e) return e; const v: any = pickField(obj, ['id', 'name']); return textId(v); }
function isKnownTypeWord(s: string): boolean { const known = ['string', 'number', 'integer', 'boolean', 'bool', 'object', 'array', 'null', 'any', 'unknown', 'int', 'float', 'str', 'list', 'dict', 'map', 'double']; return known.indexOf(normType(s)) >= 0; }
function isTypeDescriptorValue(v: unknown): boolean {
if (typeof v === 'string') return isKnownTypeWord(v);
if (isRecord(v)) { const rec = v as Record<string, unknown>; const t: any = rec['type']; if (typeof t === 'string' && isKnownTypeWord(t)) return true; if (hasAny(rec, ['properties', 'items', 'fields'])) return true; const vals = Object.values(rec); if (vals.length === 0) return false; return vals.every((x: any) => isTypeDescriptorValue(x)); }
return false;
}
function isSchemaLikeObject(obj: Record<string, unknown>): boolean {
if (hasAny(obj, ['properties', 'fields'])) return true;
const t: any = obj['type'];
if (typeof t === 'string' && isKnownTypeWord(t)) return true;
const vals = Object.values(obj);
if (vals.length === 0) return false;
return vals.every((x: any) => isTypeDescriptorValue(x));
}
function declaredStepId(obj: Record<string, unknown>, fallback: string): string {
const e = explicitStepId(obj);
if (e) return e;
if (hasAny(obj, ['inputSchema', 'outputSchema', 'input', 'output', 'inputs', 'outputs', 'errors', 'declaredErrors', 'errorCodes', 'schema', 'schemas'])) { const l = looseStepId(obj); if (l) return l; }
return fallback;
}
function makeDeclaredEntry(rawEntry: unknown, fallback: string): DeclaredEntry {
let stepId = fallback;
let inputRaw: unknown = undefined;
let outputRaw: unknown = undefined;
let declaredErrors: string[] = [];
if (isRecord(rawEntry)) {
const obj = rawEntry as Record<string, unknown>;
stepId = declaredStepId(obj, fallback);
inputRaw = pickField(obj, ['inputSchema', 'input', 'inputs', 'inputFields', 'inSchema', 'expects', 'consumes', 'requestSchema', 'request']);
outputRaw = pickField(obj, ['outputSchema', 'output', 'outputs', 'outputFields', 'outSchema', 'produces', 'returns', 'responseSchema', 'response']);
if (inputRaw === undefined && outputRaw === undefined && isRecord(obj['schema'])) { const sch = obj['schema'] as Record<string, unknown>; inputRaw = pickField(sch, ['inputSchema', 'input', 'inputs']); outputRaw = pickField(sch, ['outputSchema', 'output', 'outputs']); if (inputRaw === undefined && outputRaw === undefined) outputRaw = sch; }
if (inputRaw === undefined && outputRaw === undefined && isRecord(obj['schemas'])) { const sch2 = obj['schemas'] as Record<string, unknown>; inputRaw = pickField(sch2, ['inputSchema', 'input', 'inputs']); outputRaw = pickField(sch2, ['outputSchema', 'output', 'outputs']); }
if (inputRaw === undefined && outputRaw === undefined) { const metaKeys = ['stepId', 'step_id', 'step', 'stepName', 'id', 'name', 'description', 'title']; const nonMeta = Object.keys(obj).filter((k: string) => metaKeys.indexOf(k) < 0); if (nonMeta.length > 0) { const copy: Record<string, unknown> = {}; for (const kk of nonMeta) copy[kk] = obj[kk]; outputRaw = copy; } }
declaredErrors = extractDeclaredErrors(obj);
} else if (typeof rawEntry === 'string' && rawEntry.length > 0) { stepId = rawEntry; }
return { stepId: stepId, inputSchema: normalizeSchema(inputRaw), outputSchema: normalizeSchema(outputRaw), declaredErrors: declaredErrors };
}
function normalizeDeclared(raw: unknown): DeclaredEntry[] {
if (Array.isArray(raw)) { const out: DeclaredEntry[] = []; raw.forEach((el: any, i: number) => { out.push(makeDeclaredEntry(el, 'step-' + String(i + 1))); }); return out; }
if (isRecord(raw)) {
const obj = raw as Record<string, unknown>;
const containerKeys = ['steps', 'schemas', 'declaredSchemas', 'stepSchemas', 'entries'];
for (const ck of containerKeys) { if (hasAny(obj, [ck])) { const inner: any = obj[ck]; if (Array.isArray(inner) || isRecord(inner)) return normalizeDeclared(inner); } }
const hasDecl = hasAny(obj, ['inputSchema', 'outputSchema', 'input', 'output', 'inputs', 'outputs']);
if (hasDecl || explicitStepId(obj)) return [makeDeclaredEntry(obj, 'step-1')];
if (isSchemaLikeObject(obj)) return [makeDeclaredEntry(obj, 'step-1')];
const out2: DeclaredEntry[] = [];
for (const kk of Object.keys(obj)) out2.push(makeDeclaredEntry(obj[kk], kk));
return out2;
}
return [];
}
function stripMetaOutput(obj: Record<string, unknown>): Record<string, unknown> {
const meta = ['stepId', 'step_id', 'step', 'stepName', 'id', 'name', 'status', 'state', 'outcome', 'error', 'errors', 'failure', 'exception', 'errorInfo', 'timestamp', 'startedAt', 'finishedAt', 'durationMs'];
const out: Record<string, unknown> = {};
for (const kk of Object.keys(obj)) { if (meta.indexOf(kk) < 0) out[kk] = obj[kk]; }
return out;
}
function unwrapStepEntry(el: unknown, fallback: string, forcedId: string | undefined, index: number): StepEntry {
if (!isRecord(el)) return { stepId: forcedId || fallback, output: el, errorRaw: undefined, status: undefined, raw: el, index: index, wrapper: false };
const obj = el as Record<string, unknown>;
const outputKeys = ['output', 'outputs', 'result', 'results', 'outputValue', 'resultData', 'outputData', 'data', 'value', 'payload', 'body'];
const hasOutput = hasAny(obj, outputKeys);
const explicit = explicitStepId(obj);
const statusRaw: any = pickField(obj, ['status', 'state', 'outcome']);
const status = typeof statusRaw === 'string' ? statusRaw : undefined;
const errorRawDirect: any = pickField(obj, ['error', 'errors', 'failure', 'exception', 'errorInfo']);
if (forcedId) {
if (hasOutput) return { stepId: forcedId, output: pickField(obj, outputKeys), errorRaw: errorRawDirect, status: status, raw: el, index: index, wrapper: true };
if (explicit || hasAny(obj, ['status', 'state', 'error', 'errors'])) { const stripped = stripMetaOutput(obj); const outVal: unknown = Object.keys(stripped).length > 0 ? stripped : undefined; return { stepId: forcedId, output: outVal, errorRaw: errorRawDirect, status: status, raw: el, index: index, wrapper: true }; }
return { stepId: forcedId, output: el, errorRaw: undefined, status: undefined, raw: el, index: index, wrapper: false };
}
if (hasOutput) { const sid = explicit || looseStepId(obj) || fallback; return { stepId: sid, output: pickField(obj, outputKeys), errorRaw: errorRawDirect, status: status, raw: el, index: index, wrapper: true }; }
if (explicit) { const stripped2 = stripMetaOutput(obj); const outVal2: unknown = Object.keys(stripped2).length > 0 ? stripped2 : undefined; return { stepId: explicit, output: outVal2, errorRaw: errorRawDirect, status: status, raw: el, index: index, wrapper: true }; }
if ((status !== undefined || errorRawDirect !== undefined) && hasAny(obj, ['id', 'name'])) { const stripped3 = stripMetaOutput(obj); const outVal3: unknown = Object.keys(stripped3).length > 0 ? stripped3 : undefined; const sid3 = looseStepId(obj) || fallback; return { stepId: sid3, output: outVal3, errorRaw: errorRawDirect, status: status, raw: el, index: index, wrapper: true }; }
return { stepId: fallback, output: el, errorRaw: undefined, status: undefined, raw: el, index: index, wrapper: false };
}
function normalizeStepList(raw: unknown): StepEntry[] {
if (Array.isArray(raw)) { const out: StepEntry[] = []; raw.forEach((el: any, i: number) => { out.push(unwrapStepEntry(el, 'step-' + String(i + 1), undefined, i)); }); return out; }
if (isRecord(raw)) {
const obj = raw as Record<string, unknown>;
const containerKeys = ['stepResults', 'steps', 'results', 'entries', 'items'];
const objKeys = Object.keys(obj);
if (objKeys.length === 1 && containerKeys.indexOf(objKeys[0]) >= 0) { const inner: any = obj[objKeys[0]]; if (Array.isArray(inner) || isRecord(inner)) return normalizeStepList(inner); }
if (hasAny(obj, ['output', 'outputs', 'result', 'results', 'outputValue', 'resultData', 'outputData', 'data', 'value', 'payload', 'body']) || explicitStepId(obj)) return [unwrapStepEntry(obj, 'step-1', undefined, 0)];
const out2: StepEntry[] = [];
Object.keys(obj).forEach((kk: string, i: number) => { out2.push(unwrapStepEntry(obj[kk], kk, kk, i)); });
return out2;
}
return [];
}
function analyzeTarget(raw: unknown, stepIds: string[], schemaIds: string[], lastOutput: unknown): TargetInfo {
void lastOutput;
if (Array.isArray(raw)) {
if (raw.length === 0) return { kind: 'empty' };
let allStrings = true;
for (const el of raw) if (typeof el !== 'string') allStrings = false;
if (allStrings) return { kind: 'schema', schema: normalizeSchema(raw) };
let allFieldDesc = true;
for (const el of raw) { if (!isRecord(el)) { allFieldDesc = false; break; } const rec = el as Record<string, unknown>; const nm: any = pickField(rec, ['name', 'field', 'key', 'fieldName', 'property']); if (typeof nm !== 'string') { allFieldDesc = false; break; } if (hasAny(rec, ['output', 'result', 'data', 'value', 'stepId', 'step'])) { allFieldDesc = false; break; } if (!hasAny(rec, ['type', 'properties', 'items', 'fields'])) { allFieldDesc = false; break; } }
if (allFieldDesc) return { kind: 'schema', schema: normalizeSchema(raw) };
return { kind: 'entries', entries: normalizeStepList(raw) };
}
if (isRecord(raw)) {
const obj = raw as Record<string, unknown>;
if (isSchemaLikeObject(obj)) return { kind: 'schema', schema: normalizeSchema(obj) };
if (hasAny(obj, ['output', 'outputs', 'result', 'results', 'outputValue', 'resultData', 'outputData']) || explicitStepId(obj)) return { kind: 'entries', entries: [unwrapStepEntry(obj, 'target', undefined, 0)] };
const keys = Object.keys(obj);
if (keys.length === 0) return { kind: 'empty' };
let intersects = false;
for (const kk of keys) { if (stepIds.indexOf(kk) >= 0 || schemaIds.indexOf(kk) >= 0) intersects = true; }
if (intersects) return { kind: 'entries', entries: normalizeStepList(obj) };
let allStepLike = keys.length > 0;
for (const kk of keys) { const low = kk.toLowerCase(); if (!(low.indexOf('step') >= 0 || low.indexOf('stage') >= 0 || low.indexOf('task') >= 0)) allStepLike = false; }
if (allStepLike) { let allObjVals = true; for (const kk of keys) { const vv: any = obj[kk]; if (!(isRecord(vv) || Array.isArray(vv))) allObjVals = false; } if (allObjVals) return { kind: 'entries', entries: normalizeStepList(obj) }; }
return { kind: 'value', value: raw };
}
if (typeof raw === 'string' && isKnownTypeWord(raw)) return { kind: 'schema', schema: normalizeSchema(raw) };
return { kind: 'value', value: raw };
}
export async function executeCheckHandoffSeams(input: Record<string, unknown>): Promise<Record<string, unknown>> {
if (!isRecord(input)) throwCode('CONTRACT_VALIDATION_FAILED', 'input must be an object');
const needed = ['stepResults', 'targetOutputs', 'declaredSchemas'];
for (const k of needed) { if (!hasAny(input, [k]) || (input as any)[k] === undefined || (input as any)[k] === null) throwCode('CONTRACT_VALIDATION_FAILED', 'missing input: ' + k); }
const stepRaw: any = (input as any)['stepResults'];
const targetRaw: any = (input as any)['targetOutputs'];
const declaredRaw: any = (input as any)['declaredSchemas'];
if (!(Array.isArray(stepRaw) || isRecord(stepRaw))) throwCode('CONTRACT_VALIDATION_FAILED', 'stepResults must be an array or an object');
if (!(Array.isArray(declaredRaw) || isRecord(declaredRaw))) throwCode('CONTRACT_VALIDATION_FAILED', 'declaredSchemas must be an array or an object');
if (!(Array.isArray(targetRaw) || isRecord(targetRaw) || typeof targetRaw === 'string' || typeof targetRaw === 'number' || typeof targetRaw === 'boolean')) throwCode('TARGET_LOAD_FAILED', 'targetOutputs has an unsupported shape');
if (Array.isArray(stepRaw) && stepRaw.length === 0) throwCode('CONTRACT_VALIDATION_FAILED', 'stepResults must not be empty');
if (Array.isArray(declaredRaw) && declaredRaw.length === 0) throwCode('CONTRACT_VALIDATION_FAILED', 'declaredSchemas must not be empty');
if (isRecord(declaredRaw) && Object.keys(declaredRaw).length === 0) throwCode('CONTRACT_VALIDATION_FAILED', 'declaredSchemas must not be empty');
if (Array.isArray(targetRaw) && targetRaw.length === 0) throwCode('TARGET_LOAD_FAILED', 'targetOutputs must not be empty');
if (isRecord(targetRaw) && Object.keys(targetRaw).length === 0) throwCode('TARGET_LOAD_FAILED', 'targetOutputs must not be empty');
if (Array.isArray(stepRaw)) { for (const el of stepRaw) if (el === null || el === undefined) throwCode('CONTRACT_VALIDATION_FAILED', 'stepResults entries must not be empty'); }
if (Array.isArray(declaredRaw)) { for (const el of declaredRaw) if (el === null || el === undefined) throwCode('CONTRACT_VALIDATION_FAILED', 'declaredSchemas entries must not be empty'); }
const declared = normalizeDeclared(declaredRaw);
if (declared.length === 0) throwCode('CONTRACT_VALIDATION_FAILED', 'declaredSchemas must not be empty');
const steps = normalizeStepList(stepRaw);
if (steps.length === 0) throwCode('CONTRACT_VALIDATION_FAILED', 'stepResults must not be empty');
const schemaById: Record<string, DeclaredEntry> = {};
const schemaIds: string[] = [];
for (const d of declared) { if (!schemaById[d.stepId]) schemaById[d.stepId] = d; if (schemaIds.indexOf(d.stepId) < 0) schemaIds.push(d.stepId); }
const stepIds: string[] = [];
for (const s of steps) if (stepIds.indexOf(s.stepId) < 0) stepIds.push(s.stepId);
const targetInfo = analyzeTarget(targetRaw, stepIds, schemaIds, steps[steps.length - 1].output);
if (targetInfo.kind === 'empty') throwCode('TARGET_LOAD_FAILED', 'targetOutputs must not be empty');
function schemaForStep(step: StepEntry, idx: number): DeclaredEntry | undefined { if (schemaById[step.stepId]) return schemaById[step.stepId]; if (idx >= 0 && idx < declared.length) return declared[idx]; if (declared.length === 1) return declared[0]; return undefined; }
const seamRecords: { fromStep: string; toStep: string; seam: string }[] = [];
const seamSeen: string[] = [];
const failures: Record<string, unknown>[] = [];
const failureSeen: string[] = [];
function ensureSeam(fromStep: string, toStep: string): string { const seam = fromStep + '->' + toStep; if (seamSeen.indexOf(seam) < 0) { seamSeen.push(seam); seamRecords.push({ fromStep: fromStep, toStep: toStep, seam: seam }); } return seam; }
function addFailure(fromStep: string, toStep: string, type: string, field: string | null, expected: unknown, actual: unknown, message: string, errorCode: string | null): void { const seam = ensureSeam(fromStep, toStep); const key = fromStep + '|' + toStep + '|' + type + '|' + (field || '') + '|' + (errorCode || ''); if (failureSeen.indexOf(key) >= 0) return; failureSeen.push(key); failures.push({ fromStep: fromStep, toStep: toStep, seam: seam, type: type, field: field, expected: expected === undefined ? null : expected, actual: actual === undefined ? null : actual, message: message, errorCode: errorCode, code: errorCode }); }
function checkValueAgainstSchema(value: unknown, schema: NormSchema | undefined, fromStep: string, toStep: string, path: string, depth: number): void {
if (!schema || schema.kind === 'unknown' || schema.kind === 'any') return;
if (depth > 4) return;
const fieldForError: string | null = path.length > 0 ? path : null;
if (value === undefined) { addFailure(fromStep, toStep, 'missing-output', fieldForError, schema.kind, 'missing', (path ? path + ': ' : '') + 'missing value for a declared seam', null); return; }
const actualKind = kindOf(value);
if (actualKind !== schema.kind) { const pair = (schema.kind === 'array' && actualKind === 'object') || (schema.kind === 'object' && actualKind === 'array'); addFailure(fromStep, toStep, pair ? 'object-vs-array-mismatch' : 'type-mismatch', fieldForError, schema.kind, actualKind, (path ? path + ': ' : '') + 'expected ' + schema.kind + ' but got ' + actualKind, null); return; }
if (schema.kind === 'object' && isRecord(value)) { const rec = value as Record<string, unknown>; for (const rf of schema.req) { const childPath = path ? path + '.' + rf : rf; if (!hasAny(rec, [rf]) || rec[rf] === undefined) { const exp = schema.fields[rf] ? schema.fields[rf] : 'present'; addFailure(fromStep, toStep, 'missing-field', childPath, exp, 'missing', 'missing field: ' + childPath, null); } } for (const fk of Object.keys(schema.fieldSchemas)) { if (hasAny(rec, [fk]) && rec[fk] !== undefined) { const childPath2 = path ? path + '.' + fk : fk; checkValueAgainstSchema(rec[fk], schema.fieldSchemas[fk], fromStep, toStep, childPath2, depth + 1); } } return; }
if (schema.kind === 'array' && Array.isArray(value)) { if (schema.itemSchema && schema.itemSchema.kind !== 'unknown' && schema.itemSchema.kind !== 'any') { for (const el of value) checkValueAgainstSchema(el, schema.itemSchema, fromStep, toStep, path, depth + 1); } }
}
function checkSchemaKind(upSchema: NormSchema, downSchema: NormSchema, fromStep: string, toStep: string): void {
if (!upSchema || !downSchema) return;
if (upSchema.kind === 'unknown' || upSchema.kind === 'any' || downSchema.kind === 'unknown' || downSchema.kind === 'any') return;
if (upSchema.kind !== downSchema.kind) { const pair2 = (upSchema.kind === 'array' && downSchema.kind === 'object') || (upSchema.kind === 'object' && downSchema.kind === 'array'); addFailure(fromStep, toStep, pair2 ? 'object-vs-array-mismatch' : 'type-mismatch', null, downSchema.kind, upSchema.kind, 'declared seam mismatch: upstream outputs ' + upSchema.kind + ' but downstream expects ' + downSchema.kind, null); return; }
if (upSchema.kind === 'object' && downSchema.kind === 'object') { for (const fk of Object.keys(downSchema.fields)) { if (Object.prototype.hasOwnProperty.call(upSchema.fields, fk)) { const upType = upSchema.fields[fk]; const downType = downSchema.fields[fk]; if (upType !== 'unknown' && upType !== 'any' && downType !== 'unknown' && downType !== 'any' && upType !== downType) { const pair3 = (upType === 'array' && downType === 'object') || (upType === 'object' && downType === 'array'); addFailure(fromStep, toStep, pair3 ? 'object-vs-array-mismatch' : 'type-mismatch', fk, downType, upType, 'declared field type mismatch for ' + fk + ': upstream ' + upType + ' but downstream expects ' + downType, null); } } } }
}
function checkUndeclaredErrors(step: StepEntry, entries: DeclaredEntry[], fromStep: string, toStep: string): void {
const codes: string[] = [];
collectCodes(step.errorRaw, codes);
if (codes.length === 0 && step.wrapper && isRecord(step.raw)) { const extra: any = pickField(step.raw as Record<string, unknown>, ['errorMessage', 'failureReason', 'reason', 'exceptionMessage']); collectCodes(extra, codes); }
const declaredSet: string[] = [];
for (const e of entries) { if (e) { for (const c of e.declaredErrors) if (declaredSet.indexOf(c) < 0) declaredSet.push(c); } }
const uniq: string[] = [];
for (const c of codes) if (uniq.indexOf(c) < 0) uniq.push(c);
for (const code of uniq) { if (declaredSet.indexOf(code) >= 0) continue; addFailure(fromStep, toStep, 'undeclared-error', null, declaredSet.length > 0 ? declaredSet.join(', ') : 'declared error', code, 'undeclared error: ' + code, code); }
if (uniq.length === 0 && step.wrapper && step.status) { const st = step.status.toLowerCase(); if (st === 'error' || st === 'failed' || st === 'failure' || st === 'errored' || st === 'rejected') { if (declaredSet.indexOf('step-error') < 0) addFailure(fromStep, toStep, 'undeclared-error', null, declaredSet.length > 0 ? declaredSet.join(', ') : 'declared error', 'step-error', 'step failed without a declared error code', 'step-error'); } }
}
for (let i = 0; i + 1 < steps.length; i++) {
const fromStep = steps[i];
const toStep = steps[i + 1];
ensureSeam(fromStep.stepId, toStep.stepId);
const fromSchema = schemaForStep(fromStep, i);
const toSchema = schemaForStep(toStep, i + 1);
if (fromStep.output === undefined) addFailure(fromStep.stepId, toStep.stepId, 'missing-output', null, 'present', 'missing', 'missing output from ' + fromStep.stepId, null);
if (fromSchema && toSchema) checkSchemaKind(fromSchema.outputSchema, toSchema.inputSchema, fromStep.stepId, toStep.stepId);
if (fromSchema) checkValueAgainstSchema(fromStep.output, fromSchema.outputSchema, fromStep.stepId, toStep.stepId, '', 0);
if (toSchema) checkValueAgainstSchema(fromStep.output, toSchema.inputSchema, fromStep.stepId, toStep.stepId, '', 0);
const declForStep: DeclaredEntry[] = [];
if (fromSchema) declForStep.push(fromSchema);
if (toSchema) declForStep.push(toSchema);
checkUndeclaredErrors(fromStep, declForStep, fromStep.stepId, toStep.stepId);
}
const lastIndex = steps.length - 1;
const last = steps[lastIndex];
ensureSeam(last.stepId, 'target');
const lastSchema = schemaForStep(last, lastIndex);
if (last.output === undefined) addFailure(last.stepId, 'target', 'missing-output', null, 'present', 'missing', 'missing output from ' + last.stepId, null);
if (lastSchema) checkValueAgainstSchema(last.output, lastSchema.outputSchema, last.stepId, 'target', '', 0);
const lastDecl: DeclaredEntry[] = [];
if (lastSchema) lastDecl.push(lastSchema);
checkUndeclaredErrors(last, lastDecl, last.stepId, 'target');
if (targetInfo.kind === 'schema' && targetInfo.schema) { if (lastSchema) checkSchemaKind(lastSchema.outputSchema, targetInfo.schema, last.stepId, 'target'); checkValueAgainstSchema(last.output, targetInfo.schema, last.stepId, 'target', '', 0); }
else if (targetInfo.kind === 'value') { const template = schemaFromValue(targetInfo.value); checkValueAgainstSchema(last.output, template, last.stepId, 'target', '', 0); }
else if (targetInfo.kind === 'entries' && targetInfo.entries) {
const entries = targetInfo.entries || [];
for (const entry of entries) {
let corrIndex = -1;
for (let j = 0; j < steps.length; j++) { if (steps[j].stepId === entry.stepId) { corrIndex = j; break; } }
if (corrIndex < 0 && entries.length === 1) corrIndex = lastIndex;
if (corrIndex < 0 && entry.index >= 0 && entry.index < steps.length) corrIndex = entry.index;
if (corrIndex < 0) { addFailure(last.stepId, 'target', 'missing-field', entry.stepId, 'present in stepResults', 'missing', 'target output for ' + entry.stepId + ' has no matching step result', null); continue; }
const corr = steps[corrIndex];
const dest = corrIndex === lastIndex ? 'target' : steps[corrIndex + 1].stepId;
ensureSeam(corr.stepId, dest);
const template2 = schemaFromValue(entry.output);
checkValueAgainstSchema(corr.output, template2, corr.stepId, dest, '', 0);
const corrSchema = schemaForStep(corr, corrIndex);
const nextSchema = corrIndex + 1 < steps.length ? schemaForStep(steps[corrIndex + 1], corrIndex + 1) : undefined;
const declList: DeclaredEntry[] = [];
if (corrSchema) declList.push(corrSchema);
if (nextSchema) declList.push(nextSchema);
checkUndeclaredErrors(corr, declList, corr.stepId, dest);
}
}
const seamChecks: Record<string, unknown>[] = [];
for (const rec of seamRecords) { let count = 0; for (const f of failures) if (f['seam'] === rec.seam) count++; seamChecks.push({ fromStep: rec.fromStep, toStep: rec.toStep, seam: rec.seam, status: count > 0 ? 'fail' : 'pass', passed: count === 0, failureCount: count }); }
return { seamChecks: seamChecks, seamFailures: failures };
}
