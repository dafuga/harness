type CodeError = Error & { code: string }; function makeError(code: string, message: string): CodeError { const err = new Error(message) as CodeError; err.code = code; return err; } function isRecord(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === 'object' && !Array.isArray(value); } function deepCopy(value: unknown): unknown { if (value === undefined) return undefined; try { return JSON.parse(JSON.stringify(value)) as unknown; } catch { return value; } } function deepEqual(a: unknown, b: unknown): boolean { if (a === b) return true; if (Array.isArray(a) && Array.isArray(b)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) { if (!deepEqual(a[i], b[i])) return false; } return true; } if (isRecord(a) && isRecord(b)) { const aKeys = Object.keys(a); const bKeys = Object.keys(b); if (aKeys.length !== bKeys.length) return false; for (const key of aKeys) { if (!Object.prototype.hasOwnProperty.call(b, key)) return false; if (!deepEqual(a[key], b[key])) return false; } return true; } return false; } function textField(record: Record<string, unknown>, key: string): string | undefined { const v = record[key]; return typeof v === 'string' && v.length > 0 ? v : undefined; } function numField(record: Record<string, unknown>, key: string): number | undefined { const v = record[key]; return typeof v === 'number' && Number.isFinite(v) ? v : undefined; } function hasPaid(v: unknown, depth: number): boolean { if (depth > 8) return false; if (Array.isArray(v)) { for (const item of v) { if (hasPaid(item, depth + 1)) return true; } return false; } if (!isRecord(v)) return false; if (v.paidCall === true || v.needsPaidCall === true || v.externalCall === true || v.useExternalProvider === true || v.paid === true || v.external === true) return true; const c = numField(v, 'estimatedCost') ?? numField(v, 'cost'); if (c !== undefined && c > 0) return true; for (const k of Object.keys(v)) { if (hasPaid(v[k], depth + 1)) return true; } return false; } function totalCost(v: unknown, depth: number): number { if (depth > 8) return 0; if (Array.isArray(v)) { let s = 0; for (const item of v) s += totalCost(item, depth + 1); return s; } if (!isRecord(v)) return 0; let s = 0; const d = numField(v, 'estimatedCost') ?? numField(v, 'cost'); if (d !== undefined && d > 0) s += d; for (const k of Object.keys(v)) { if (k === 'estimatedCost' || k === 'cost') continue; s += totalCost(v[k], depth + 1); } return s; } function assertGuardAllows(guard: Record<string, unknown>, sources: unknown[]): void { const mode = textField(guard, 'mode') ?? textField(guard, 'environment') ?? textField(guard, 'env') ?? ''; const refusePaid = guard.refusePaidCalls === true || guard.refuseExternalCalls === true; const localFake = mode === 'local-fake' || mode === 'local' || mode === 'fake'; const cap = numField(guard, 'budgetCap') ?? numField(guard, 'maxBudget') ?? numField(guard, 'budgetLimit'); let paid = false; let cost = 0; for (const source of sources) { if (hasPaid(source, 0)) paid = true; cost += totalCost(source, 0); } if ((refusePaid || localFake) && paid) throw makeError('MOCK_GUARD_VIOLATION', 'Paid or external calls are refused under the guard.'); if (cap !== undefined && cost > cap) throw makeError('BUDGET_CAP_EXCEEDED', 'Estimated cost exceeds the budget cap.'); } function copyRecord(record: Record<string, unknown>): Record<string, unknown> { const out: Record<string, unknown> = {}; for (const k of Object.keys(record)) out[k] = deepCopy(record[k]); return out; } function applyStringField(current: unknown, field: string | undefined, fn: (v: string) => string): unknown { if (field !== undefined && isRecord(current) && typeof current[field] === 'string') { const out = copyRecord(current); out[field] = fn(current[field] as string); return out; } if (typeof current === 'string') return fn(current); return deepCopy(current); } function applyStep(current: unknown, step: Record<string, unknown>): unknown { const op = textField(step, 'operation') ?? textField(step, 'action') ?? textField(step, 'type') ?? 'identity'; const field = textField(step, 'field'); if (op === 'pick') { if (!isRecord(current)) return deepCopy(current); const fields = step.fields; if (!Array.isArray(fields)) return deepCopy(current); const out: Record<string, unknown> = {}; for (const item of fields) { if (typeof item === 'string' && Object.prototype.hasOwnProperty.call(current, item)) out[item] = deepCopy(current[item]); } return out; } if (op === 'uppercase' || op === 'upper') return applyStringField(current, field, (v) => v.toUpperCase()); if (op === 'lowercase' || op === 'lower') return applyStringField(current, field, (v) => v.toLowerCase()); if (op === 'trim') return applyStringField(current, field, (v) => v.trim()); if (op === 'wrap') { const prefix = textField(step, 'prefix') ?? ''; const suffix = textField(step, 'suffix') ?? ''; return applyStringField(current, field, (v) => prefix + v + suffix); } if (op === 'add') { const delta = numField(step, 'value') ?? numField(step, 'delta') ?? 1; if (field !== undefined && isRecord(current) && typeof current[field] === 'number') { const out = copyRecord(current); out[field] = (current[field] as number) + delta; return out; } if (typeof current === 'number') return current + delta; return deepCopy(current); } if (op === 'assign' || op === 'set') { const val = Object.prototype.hasOwnProperty.call(step, 'value') ? deepCopy(step.value) : undefined; if (field !== undefined && isRecord(current)) { const out = copyRecord(current); out[field] = val; return out; } return val; } if (op === 'append') { const txt = textField(step, 'value') ?? textField(step, 'text') ?? ''; return applyStringField(current, field, (v) => v + txt); } return deepCopy(current); } function contractHasFlow(contract: Record<string, unknown>): boolean { const steps = contract.steps ?? contract.flow; if (Array.isArray(steps) && steps.length > 0) return true; const rows = contract.judgeRows ?? contract.rows ?? contract.testRows; return Array.isArray(rows) && rows.length > 0; } function isRealFactoryContract(contract: Record<string, unknown>, steps: unknown[]): boolean {
	if (typeof contract.schemaVersion === 'number') return true;
	if (typeof contract.name === 'string' && Array.isArray(contract.flows)) return true;
	if (steps.length === 0) return false;
	return steps.every((s) => isRecord(s) && s.operation === undefined && s.action === undefined && (typeof s.kind === 'string' || typeof s.placement === 'string'));
}

type Fields = Record<string, unknown>;
type Adapter = (action: string, request: Fields) => Promise<Fields>;
type Dependencies = { 'read-target-files': Adapter; 'run-target-factory'?: Adapter };

function invalid(message: string): never {
	throw makeError('CONTRACT_VALIDATION_FAILED', message);
}

function validateRequest(input: Fields) {
	if (!isRecord(input)) invalid('Input object is missing.');
	const { targetContract, sampleInput, environmentGuard } = input;
	if (targetContract === undefined || targetContract === null) invalid('Missing targetContract.');
	if (sampleInput === undefined) invalid('Missing sampleInput.');
	if (environmentGuard === undefined || environmentGuard === null) invalid('Missing environmentGuard.');
	const guard = typeof environmentGuard === 'string' ? { mode: environmentGuard } : environmentGuard;
	if (!isRecord(guard)) invalid('environmentGuard must be an object or mode text.');
	if (guard.ready === false || guard.prepared === false || guard.satisfied === false)
		throw makeError('SEAM_CHECK_FAILED', 'environmentGuard is not satisfied yet.');
	const policy = textField(guard, 'failurePolicy') === 'continue' ? 'continue' : 'stop';
	return { targetContract, sampleInput, guard, policy };
}

function contractSource(target: unknown): { inline: Fields; path?: string } {
	if (typeof target === 'string') {
		if (!target.length) invalid('targetContract path is empty.');
		return { inline: {}, path: target };
	}
	if (!isRecord(target)) invalid('targetContract must be text or an object.');
	const path = textField(target, 'path') ?? textField(target, 'contractPath') ??
		textField(target, 'file') ?? textField(target, 'targetPath');
	return { inline: target, path };
}

async function readContract(path: string, deps: Dependencies): Promise<Fields> {
	const reader = deps?.['read-target-files'];
	if (typeof reader !== 'function') throw makeError('TARGET_LOAD_FAILED', 'Target file reader is not available.');
	let reply: Fields;
	try {
		reply = await reader('read', { path });
	} catch {
		throw makeError('TARGET_LOAD_FAILED', 'Target contract file could not be loaded.');
	}
	if (!isRecord(reply) || typeof reply.content !== 'string' || reply.content.length === 0)
		throw makeError('TARGET_LOAD_FAILED', 'Target contract file returned no content.');
	let parsed: unknown;
	try {
		parsed = JSON.parse(reply.content);
	} catch {
		throw makeError('TARGET_LOAD_FAILED', 'Target contract file is not valid contract data.');
	}
	if (!isRecord(parsed)) invalid('Loaded target contract must be an object.');
	return parsed;
}

function runnerOptions(guard: Fields) {
	const mode = textField(guard, 'mode') ?? textField(guard, 'environment') ?? 'mock';
	const mock = ['mock', 'local-fake', 'local', 'fake'].includes(mode) || guard.refusePaidCalls === true;
	const budgetUsd = numField(guard, 'budgetCap') ?? numField(guard, 'maxBudget') ?? numField(guard, 'budgetLimit');
	const maxModel = textField(guard, 'maxModel');
	return { mock, budgetUsd, maxModel };
}

function runnerRequest(guard: Fields, contract: Fields, source: ReturnType<typeof contractSource>, sample: unknown) {
	const { mock, budgetUsd, maxModel } = runnerOptions(guard);
	const flow = textField(guard, 'flow') ?? textField(contract, 'flowName');
	const name = textField(contract, 'name') ?? textField(source.inline, 'name');
	return {
		...(name ? { name } : {}),
		...(source.path ? { planPath: source.path } : {}),
		mock,
		inputs: isRecord(sample) ? sample : {},
		...(budgetUsd !== undefined ? { budgetUsd } : {}),
		...(maxModel ? { maxModel } : {}),
		...(flow ? { flow } : {})
	};
}

function runnerResult(reply: Fields, stop: boolean) {
	const stepResults = Array.isArray(reply.stepResults) ? reply.stepResults as Fields[] : [];
	const targetOutputs = isRecord(reply.targetOutputs) ? reply.targetOutputs : { result: deepCopy(reply) };
	if (reply.ok === false && stop) {
		const failed = stepResults.find((step) => step.status === 'failed');
		const reason = failed && typeof failed.error === 'string' ? failed.error : 'A real target factory step failed.';
		throw makeError('TEST_FAILED', reason);
	}
	return { stepResults, targetOutputs };
}

function requireStep(step: unknown): Fields {
	if (!isRecord(step)) invalid('Each factory step must be an object.');
	return step;
}

function runLocalSteps(steps: unknown[], sample: unknown, stop: boolean) {
	let current = deepCopy(sample);
	const stepResults: Fields[] = [];
	for (let i = 0; i < steps.length; i++) {
		const step = requireStep(steps[i]);
		const id = textField(step, 'id') ?? textField(step, 'name') ?? 'step-' + String(i + 1);
		const failed = step.shouldFail === true;
		if (failed && stop) throw makeError('TEST_FAILED', 'A step failed and failurePolicy is stop.');
		if (!failed) current = applyStep(current, step);
		stepResults.push({ id, status: failed ? 'failed' : 'passed', output: deepCopy(current) });
	}
	const targetOutputs = isRecord(current) ? deepCopy(current) : { result: deepCopy(current) };
	return { stepResults, targetOutputs };
}

function firstOwnKey(row: Fields, keys: string[]) {
	return keys.find((key) => Object.prototype.hasOwnProperty.call(row, key));
}

function judgeRow(row: unknown, index: number, sample: unknown, steps: unknown[]) {
	if (!isRecord(row)) invalid('Each judge row must be an object.');
	const id = textField(row, 'id') ?? textField(row, 'name') ?? 'row-' + String(index + 1);
	const inputKey = firstOwnKey(row, ['input', 'sampleInput', 'args']);
	let actual = deepCopy(inputKey ? row[inputKey] : sample);
	const override = row.steps ?? row.flow;
	const effective = Array.isArray(override) && override.length > 0 ? override : steps;
	for (const step of effective) actual = applyStep(actual, requireStep(step));
	const key = firstOwnKey(row, ['expected', 'expectedOutput', 'output']);
	const expected = key && row[key];
	const passed = !key || deepEqual(actual, expected);
	const result: Fields = { id, status: passed ? 'passed' : 'failed', output: deepCopy(actual) };
	if (key) result.expected = deepCopy(expected);
	return { result, actual, passed };
}

function runJudgeRows(rows: unknown[], steps: unknown[], sample: unknown, stop: boolean) {
	if (!rows.length) invalid('Judge mode needs judgeRows built by factoryBuildRows.');
	const stepResults: Fields[] = [];
	const outputs: unknown[] = [];
	let verdict = 'pass';
	for (let i = 0; i < rows.length; i++) {
		const { result, actual, passed } = judgeRow(rows[i], i, sample, steps);
		if (!passed) verdict = 'fail';
		stepResults.push(result);
		outputs.push(deepCopy(actual));
		if (!passed && stop) throw makeError('TEST_FAILED', 'A judge row failed.');
	}
	return { stepResults, verdict, outputs };
}

function executionPlan(contract: Fields) {
	const mode = textField(contract, 'mode') ?? textField(contract, 'runner') ?? textField(contract, 'kind') ?? '';
	const flow = contract.steps ?? contract.flow;
	const judges = contract.judgeRows ?? contract.rows ?? contract.testRows;
	const steps: unknown[] = Array.isArray(flow) && flow.length ? flow : [];
	const rows: unknown[] = Array.isArray(judges) && judges.length ? judges : [];
	const judge = ['judgeRows', 'factoryBuildJudge', 'judge'].includes(mode) || (rows.length > 0 && !steps.length);
	return { steps, rows, judge };
}

function stopOnFailure(contract: Fields, policy: string) {
	const override = textField(contract, 'failurePolicy');
	if (override === 'continue' || override === 'stop') return override === 'stop';
	return policy === 'stop';
}

export async function executeRunTargetSteps(input: Fields, deps: Dependencies): Promise<Fields> {
	const { targetContract, sampleInput, guard, policy } = validateRequest(input);
	const source = contractSource(targetContract);
	assertGuardAllows(guard, [source.inline, sampleInput]);
	const loaded = source.path !== undefined && !contractHasFlow(source.inline)
		? await readContract(source.path, deps) : undefined;
	const contract = copyRecord(source.inline);
	if (loaded) {
		for (const key of Object.keys(loaded)) contract[key] = deepCopy(loaded[key]);
	}
	const stop = stopOnFailure(contract, policy);
	assertGuardAllows(guard, [contract, sampleInput]);
	const { steps, rows, judge } = executionPlan(contract);
	if (judge) {
		const { stepResults, verdict, outputs } = runJudgeRows(rows, steps, sampleInput, stop);
		const module = textField(contract, 'module') ?? textField(contract, 'name') ?? 'module';
		return { stepResults, targetOutputs: { module, verdict, outputs } };
	}
	if (!steps.length) invalid('Target contract needs steps for factoryRunRunner.');
	const runner = deps?.['run-target-factory'];
	if (typeof runner === 'function' && isRealFactoryContract(contract, steps)) {
		const request = runnerRequest(guard, contract, source, sampleInput);
		return runnerResult(await runner('run', request), stop);
	}
	return runLocalSteps(steps, sampleInput, stop);
}
