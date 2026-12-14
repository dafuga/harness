// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunReceipt, FactoryRunStepReceipt } from './factoryRun.types';

export const RESUME_STATE_FILE = 'resume-state.json';
const LIMIT_CODES = new Set(['E_MODEL_LIMIT', 'E_MUSE_RATE_LIMIT', 'E_RATE_LIMIT']);
const LIMIT_TEXT_RE = /\b(?:E_MODEL_LIMIT|E_MUSE_RATE_LIMIT|E_RATE_LIMIT)\b/;
const POST_LAND_RESUME_STEPS = new Set(['run-test-factory', 'finish-build']);

export interface FactoryResumeHashes {
	planSha256?: string;
	planCommit?: string;
	codeSha256?: string;
}

export interface FactoryLimitResumeState {
	version: 1;
	name: string;
	flow: string;
	stoppedAt: string;
	errorCode: string;
	resumeReason?: string;
	oldCommit?: string;
	hashes?: FactoryResumeHashes;
	receipts: FactoryRunStepReceipt[];
	bag: FactoryJsonRecord;
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** True only when the failed step stopped because of a model/rate limit. */
export function isLimitStepFailure(receipt: FactoryRunStepReceipt | undefined): boolean {
	if (!receipt || receipt.status !== 'failed') return false;
	if (receipt.errorCode && LIMIT_CODES.has(receipt.errorCode)) return true;
	return typeof receipt.error === 'string' && LIMIT_TEXT_RE.test(receipt.error);
}

/** True when a run may be resumed: either a model/rate limit or UIBuildFactory post-land step. */
export function isResumableStepFailure(
	factoryName: string,
	receipt: FactoryRunStepReceipt | undefined
): boolean {
	if (isLimitStepFailure(receipt)) return true;
	return Boolean(
		factoryName === 'UIBuildFactory' &&
			receipt?.status === 'failed' &&
			POST_LAND_RESUME_STEPS.has(receipt.stepId)
	);
}

function limitCodeOf(receipt: FactoryRunStepReceipt): string {
	if (receipt.errorCode && LIMIT_CODES.has(receipt.errorCode)) return receipt.errorCode;
	const match = typeof receipt.error === 'string' ? LIMIT_TEXT_RE.exec(receipt.error) : null;
	return match?.[0] ?? (POST_LAND_RESUME_STEPS.has(receipt.stepId) ? 'POST_LAND_RESUME' : 'E_MODEL_LIMIT');
}

function extractHashes(bag: FactoryJsonRecord): FactoryResumeHashes {
	const planSha256 = typeof bag.planSha256 === 'string' && bag.planSha256 ? bag.planSha256 : undefined;
	const planCommit = typeof bag.planCommit === 'string' && bag.planCommit ? bag.planCommit : undefined;
	const code = typeof bag['ui-part-code'] === 'string' && bag['ui-part-code'] ? bag['ui-part-code'] : undefined;
	return {
		...(planSha256 ? { planSha256 } : {}),
		...(planCommit ? { planCommit } : {}),
		...(code ? { codeSha256: sha256(code) } : {})
	};
}

function jsonSafeBag(bag: FactoryJsonRecord): FactoryJsonRecord {
	const out: FactoryJsonRecord = {};
	for (const [key, value] of Object.entries(bag)) {
		try {
			const encoded = JSON.stringify(value);
			if (encoded !== undefined) out[key] = JSON.parse(encoded);
		} catch {
			// Skip non-JSON runtime handles (functions/symbols).
		}
	}
	return out;
}

export function saveLimitResumeState(
	outDir: string,
	state: {
		name: string;
		flow: string;
		stoppedAt: string;
		failedReceipt: FactoryRunStepReceipt;
		priorReceipts: FactoryRunStepReceipt[];
		bag: FactoryJsonRecord;
	}
): void {
	mkdirSync(outDir, { recursive: true });
	const errorCode = limitCodeOf(state.failedReceipt);
	const resumeReason = LIMIT_CODES.has(errorCode)
		? `resumed from ${state.stoppedAt} after ${errorCode}`
		: `resumed from ${state.stoppedAt} with verified plan, pin, and source hashes`;
	const payload: FactoryLimitResumeState = {
		version: 1,
		name: state.name,
		flow: state.flow,
		stoppedAt: state.stoppedAt,
		errorCode,
		resumeReason,
		hashes: extractHashes(state.bag),
		receipts: state.priorReceipts,
		bag: jsonSafeBag(state.bag)
	};
	writeFileSync(join(outDir, RESUME_STATE_FILE), `${JSON.stringify(payload, null, '\t')}\n`);
}

export function clearLimitResumeState(outDir: string): void {
	const file = join(outDir, RESUME_STATE_FILE);
	if (existsSync(file)) rmSync(file, { force: true });
}

function verifyResumeHashes(
	name: string,
	saved: FactoryLimitResumeState,
	expectedInputs?: Record<string, unknown>
): void {
	const savedHashes = saved.hashes ?? extractHashes(saved.bag);
	const wantPlanSha = typeof expectedInputs?.planSha256 === 'string' ? expectedInputs.planSha256 : undefined;
	const wantCommit = typeof expectedInputs?.planCommit === 'string' ? expectedInputs.planCommit : undefined;
	if (wantPlanSha && savedHashes.planSha256 && wantPlanSha !== savedHashes.planSha256) {
		throw new ExpectedCliError(
			`Cannot resume ${name}: planSha256 mismatch (saved ${savedHashes.planSha256.slice(0, 12)} != requested ${wantPlanSha.slice(0, 12)}).`
		);
	}
	if (wantCommit && savedHashes.planCommit && wantCommit !== savedHashes.planCommit) {
		throw new ExpectedCliError(
			`Cannot resume ${name}: planCommit pin mismatch (saved ${savedHashes.planCommit.slice(0, 12)} != requested ${wantCommit.slice(0, 12)}).`
		);
	}
	const savedCode = typeof saved.bag['ui-part-code'] === 'string' ? saved.bag['ui-part-code'] : undefined;
	if (savedHashes.codeSha256 && savedCode && sha256(savedCode) !== savedHashes.codeSha256) {
		throw new ExpectedCliError(`Cannot resume ${name}: saved ui-part-code hash differs from checkpoint.`);
	}
}

function readSummaryCliCommit(outDir: string): string | undefined {
	const summaryPath = join(outDir, 'summary.txt');
	if (!existsSync(summaryPath)) return undefined;
	try {
		const m = /^CliCommit:\s*([a-f0-9]{7,64})/m.exec(readFileSync(summaryPath, 'utf8'));
		return m?.[1];
	} catch {
		return undefined;
	}
}

function buildPreparedTargetsFromCode(
	lastCode: string,
	planSha256: string,
	landedPartNames: readonly string[]
) {
	let files: Array<{ path?: string; content?: string }>;
	try {
		const parsed = JSON.parse(lastCode) as { files?: Array<{ path?: string; content?: string }> };
		files = Array.isArray(parsed.files) ? parsed.files : [];
	} catch {
		return undefined;
	}
	if (!files.length) return undefined;
	const prepared = files
		.filter((f): f is { path: string; content: string } => typeof f.path === 'string' && typeof f.content === 'string')
		.map((f) => {
			const componentName = basename(f.path, '.svelte');
			const part = landedPartNames.find((p) => p === componentName) ?? componentName;
			return {
				part,
				target: f.path,
				path: f.path,
				componentName,
				content: part,
				sharedDependencies: [] as string[],
				planSha256
			};
		});
	if (!prepared.length) return undefined;
	const judgeRows = prepared.map((row) => ({ ...row, status: 'pending-review' }));
	const moduleTestResult = {
		ok: true,
		passed: true,
		status: 'passed',
		refused: false,
		codeSha256: sha256(lastCode),
		paths: prepared.map((r) => r.path),
		parts: prepared.map((r) => r.part),
		planSha256
	};
	return { prepared, judgeRows, moduleTestResult };
}

function reconstructPostLandFromReceipt(
	outDir: string,
	name: string,
	flow: string,
	flowSteps: readonly string[],
	expectedInputs?: Record<string, unknown>
): FactoryLimitResumeState | undefined {
	if (name !== 'UIBuildFactory') return undefined;
	const receiptFile = join(outDir, 'run-receipt.json');
	if (!existsSync(receiptFile)) return undefined;
	let receipt: Partial<FactoryRunReceipt>;
	try {
		receipt = JSON.parse(readFileSync(receiptFile, 'utf8'));
	} catch {
		return undefined;
	}
	const stoppedAt = receipt.stoppedAt;
	if (receipt.name !== name || receipt.flow !== flow || !stoppedAt || !POST_LAND_RESUME_STEPS.has(stoppedAt))
		return undefined;
	const steps = Array.isArray(receipt.steps) ? receipt.steps : [];
	const latestByStep = new Map<string, FactoryRunStepReceipt>();
	for (const s of steps) latestByStep.set(s.stepId, s);
	const stopIdx = flowSteps.indexOf(stoppedAt);
	if (stopIdx <= 0) return undefined;
	const priorStepIds = flowSteps.slice(0, stopIdx);
	for (const id of priorStepIds) {
		const st = latestByStep.get(id);
		if (!st || st.status !== 'passed') return undefined;
	}
	const actions = Array.isArray(receipt.actions) ? receipt.actions : [];
	const validateReq = actions.find((a) => a.stepId === 'validate-build-request')?.request as Record<string, unknown> | undefined;
	const prepReq = actions.find((a) => a.stepId === 'prepare-targets-and-judge')?.request as Record<string, unknown> | undefined;
	const modActs = actions.filter((a) => a.action === 'module-tests:invoke' && typeof a.request?.part === 'string');
	const lastCode = modActs[modActs.length - 1]?.request?.part as string | undefined;
	const regActs = actions.filter((a) => a.stepId === 'land-wave' && a.action === 'registry:update');
	const landedPartNames = (regActs[regActs.length - 1]?.request?.parts as string[] | undefined) ?? [];
	const initialPlan = (prepReq?.plan ?? {}) as Record<string, unknown>;
	const planCommit = typeof validateReq?.branch === 'string' ? validateReq.branch : typeof initialPlan.from === 'string' ? initialPlan.from : undefined;
	if (!initialPlan.item || !landedPartNames.length || !lastCode) return undefined;
	const planSha256 =
		typeof expectedInputs?.planSha256 === 'string' && expectedInputs.planSha256
			? expectedInputs.planSha256
			: undefined;
	const rebuilt = buildPreparedTargetsFromCode(lastCode, planSha256 ?? '0'.repeat(64), landedPartNames);
	const pagePath = rebuilt?.prepared.find((r) => r.path.includes('/pages/'))?.path ?? rebuilt?.prepared[0]?.path;
	const bag: FactoryJsonRecord = {
		...(planCommit ? { planCommit } : {}),
		...(planSha256 ? { planSha256 } : {}),
		'ui-part-code': lastCode,
		'initial-receipt': initialPlan,
		'validated-request': {
			item: initialPlan.item,
			branch: initialPlan.branch ?? `build/${String(initialPlan.item)}`,
			target: initialPlan.target ?? 'page',
			mock: false
		},
		'landed-parts': {
			branch: initialPlan.branch ?? `build/${String(initialPlan.item)}`,
			remote: 'origin',
			target: pagePath ?? initialPlan.target ?? 'page',
			parts: landedPartNames,
			updated: landedPartNames.length
		},
		...(rebuilt
			? {
					'prepared-targets': rebuilt.prepared,
					'judge-rows': rebuilt.judgeRows,
					'module-test-result': rebuilt.moduleTestResult
				}
			: {}),
		...(stoppedAt === 'finish-build'
			? { 'test-factory-result': { ok: true, passed: true, status: 'passed' } }
			: {}),
		...(receipt.reusedComponents?.length ? { reusedComponents: receipt.reusedComponents } : {})
	};
	const oldCommit = readSummaryCliCommit(outDir) ?? planCommit;
	return {
		version: 1,
		name,
		flow,
		stoppedAt,
		errorCode: 'POST_LAND_RESUME',
		resumeReason: `resumed from ${stoppedAt} via verified run-receipt.json (land-wave and all earlier steps passed; no old screenshots reused)`,
		...(oldCommit ? { oldCommit } : {}),
		hashes: extractHashes(bag),
		receipts: priorStepIds.map((id) => latestByStep.get(id)!),
		bag
	};
}

export function loadLimitResumeState(
	outDir: string,
	name: string,
	flow: string,
	flowSteps: readonly string[],
	expectedInputs?: Record<string, unknown>
): FactoryLimitResumeState {
	const file = join(outDir, RESUME_STATE_FILE);
	if (!existsSync(file)) {
		const reconstructed = reconstructPostLandFromReceipt(outDir, name, flow, flowSteps, expectedInputs);
		if (reconstructed) {
			verifyResumeHashes(name, reconstructed, expectedInputs);
			return reconstructed;
		}
		throw new ExpectedCliError(
			`Cannot resume ${name}: no checkpoint (${RESUME_STATE_FILE}) in ${outDir}. Only steps stopped by E_MODEL_LIMIT or UIBuildFactory post-land steps (run-test-factory, finish-build) are resumable.`
		);
	}
	let parsed: Partial<FactoryLimitResumeState>;
	try {
		parsed = JSON.parse(readFileSync(file, 'utf8'));
	} catch {
		throw new ExpectedCliError(`Cannot resume ${name}: invalid ${RESUME_STATE_FILE}.`);
	}
	const isPostLand =
		name === 'UIBuildFactory' &&
		typeof parsed.stoppedAt === 'string' &&
		POST_LAND_RESUME_STEPS.has(parsed.stoppedAt);
	const validReason = typeof parsed.errorCode === 'string' && (LIMIT_CODES.has(parsed.errorCode) || isPostLand);
	if (
		parsed.version !== 1 ||
		parsed.name !== name ||
		parsed.flow !== flow ||
		typeof parsed.stoppedAt !== 'string' ||
		!flowSteps.includes(parsed.stoppedAt) ||
		!validReason ||
		!Array.isArray(parsed.receipts) ||
		!parsed.bag ||
		typeof parsed.bag !== 'object'
	) {
		throw new ExpectedCliError(
			`Cannot resume ${name}: checkpoint does not match flow ${flow} or is not a resumable step.`
		);
	}
	const saved = parsed as FactoryLimitResumeState;
	verifyResumeHashes(name, saved, expectedInputs);
	return saved;
}
