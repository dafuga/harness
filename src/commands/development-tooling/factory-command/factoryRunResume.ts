// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunReceipt, FactoryRunStepReceipt } from './factoryRun.types';

export const RESUME_STATE_FILE = 'resume-state.json';

/** Return a fresh `<outDir>/resume-<HHMMSS>` folder so resuming never overwrites the original run-receipt.json. */
export function resumeOutputDir(baseDir: string, now = new Date()): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	const stamp = `${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
	let candidate = join(baseDir, `resume-${stamp}`);
	for (let i = 1; existsSync(candidate); i++) {
		candidate = join(baseDir, `resume-${stamp}-${i}`);
	}
	return candidate;
}
const LIMIT_CODES = new Set(['E_MODEL_LIMIT', 'E_MUSE_RATE_LIMIT', 'E_RATE_LIMIT', 'RATE_LIMITED', 'PROVIDER_DOWN']);
const LIMIT_TEXT_RE = /\b(?:E_MODEL_LIMIT|E_MUSE_RATE_LIMIT|E_RATE_LIMIT|RATE_LIMITED|PROVIDER_DOWN)\b/;
const POST_LAND_RESUME_STEPS = new Set(['run-test-factory', 'finish-build']);
const UI_BUILD_RESUME_STEPS = new Set([
	'code-part',
	'run-module-unit-tests',
	'test-part-and-eye-review',
	'land-wave',
	'run-test-factory',
	'finish-build'
]);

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
	needsFreshModuleTests?: boolean;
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

/** True when a run may be resumed: a model/rate limit or any UIBuildFactory build/test/land step. */
export function isResumableStepFailure(
	factoryName: string,
	receipt: FactoryRunStepReceipt | undefined
): boolean {
	if (isLimitStepFailure(receipt)) return true;
	return Boolean(
		factoryName === 'UIBuildFactory' &&
			receipt?.status === 'failed' &&
			UI_BUILD_RESUME_STEPS.has(receipt.stepId)
	);
}

function limitCodeOf(receipt: FactoryRunStepReceipt): string {
	if (receipt.errorCode && LIMIT_CODES.has(receipt.errorCode)) return receipt.errorCode;
	const match = typeof receipt.error === 'string' ? LIMIT_TEXT_RE.exec(receipt.error) : null;
	if (match?.[0]) return match[0];
	if (POST_LAND_RESUME_STEPS.has(receipt.stepId)) return 'POST_LAND_RESUME';
	if (UI_BUILD_RESUME_STEPS.has(receipt.stepId)) return 'UI_BUILD_RESUME';
	return 'E_MODEL_LIMIT';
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
	const resumeReason =
		errorCode === 'PROVIDER_DOWN'
			? `resumed from ${state.stoppedAt} after PROVIDER_DOWN (provider outage, no page fault)`
			: errorCode === 'RATE_LIMITED'
				? `resumed from ${state.stoppedAt} after RATE_LIMITED (HTTP 429 backoff, no page fault)`
				: LIMIT_CODES.has(errorCode)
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

function targetContentFromPlan(
	part: string,
	path: string,
	approvedPlan?: unknown
): string {
	const planObj =
		approvedPlan && typeof approvedPlan === 'object' && !Array.isArray(approvedPlan)
			? (approvedPlan as Record<string, unknown>)
			: undefined;
	const wiring =
		planObj?.uiWiring && typeof planObj.uiWiring === 'object' && !Array.isArray(planObj.uiWiring)
			? (planObj.uiWiring as Record<string, unknown>)
			: planObj;
	const components = Array.isArray(wiring?.components)
		? (wiring.components as Array<Record<string, unknown>>)
		: [];
	const comp = components.find((c) => c?.component === path);
	const lines: string[] = [part];
	for (const f of Array.isArray(comp?.fields) ? (comp.fields as string[]) : []) lines.push(f);
	for (const a of Array.isArray(comp?.actions) ? (comp.actions as string[]) : []) lines.push(a);
	const states = Array.isArray(wiring?.states)
		? (wiring.states as Array<{ name?: string }>).map((s) => s.name).filter(Boolean)
		: [];
	if (states.length) lines.push('States: ' + states.join(', '));
	if (lines.length === 1 && /^packages\/(?:reports|hub)\/src\/built\/pages\/Hub[A-Z]\w*Page\.svelte$/.test(path)) {
		lines.push(`${part} -> plan`, 'States: populated');
	}
	return lines.join('\n');
}

function buildPreparedTargetsFromCode(
	lastCode: string,
	planSha256: string,
	landedPartNames: readonly string[],
	approvedPlan?: unknown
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
				content: targetContentFromPlan(part, f.path, approvedPlan),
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
	expectedInputs?: Record<string, unknown>,
	resumeFrom?: string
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
	const explicitTarget = resumeFrom && flowSteps.includes(resumeFrom) ? resumeFrom : undefined;
	const stoppedAt = explicitTarget ?? receipt.stoppedAt;
	if (
		receipt.name !== name ||
		receipt.flow !== flow ||
		!stoppedAt ||
		(!explicitTarget && !POST_LAND_RESUME_STEPS.has(stoppedAt))
	)
		return undefined;
	const steps = Array.isArray(receipt.steps) ? receipt.steps : [];
	const latestByStep = new Map<string, FactoryRunStepReceipt>();
	const lastPassedByStep = new Map<string, FactoryRunStepReceipt>();
	for (const s of steps) {
		latestByStep.set(s.stepId, s);
		if (s.status === 'passed') lastPassedByStep.set(s.stepId, s);
	}
	const stopIdx = flowSteps.indexOf(stoppedAt);
	if (stopIdx <= 0) return undefined;
	const priorStepIds = flowSteps.slice(0, stopIdx);
	for (const id of priorStepIds) {
		const st = id === 'run-test-factory' ? latestByStep.get(id) : lastPassedByStep.get(id);
		if (!st || st.status !== 'passed') {
			if (explicitTarget) {
				throw new ExpectedCliError(
					`Cannot resume ${name} from ${explicitTarget}: prior step ${id} has not passed (cannot skip forward).`
				);
			}
			return undefined;
		}
	}
	const actions = Array.isArray(receipt.actions) ? receipt.actions : [];
	const validateReq = actions.find((a) => a.stepId === 'validate-build-request')?.request as Record<string, unknown> | undefined;
	const prepReq = actions.find((a) => a.stepId === 'prepare-targets-and-judge')?.request as Record<string, unknown> | undefined;
	let pendingCode: string | undefined;
	let pendingRound = 0;
	let lastLanded: { code: string; parts: string[]; round: number } | undefined;
	for (const a of actions) {
		if (a.action === 'module-tests:invoke' && typeof a.request?.part === 'string') {
			pendingCode = a.request.part;
			pendingRound += 1;
		} else if (
			a.stepId === 'land-wave' &&
			a.action === 'registry:update' &&
			Array.isArray(a.request?.parts) &&
			a.request.parts.length > 0 &&
			pendingCode
		) {
			lastLanded = {
				code: pendingCode,
				parts: a.request.parts.map(String),
				round: pendingRound
			};
		}
	}
	const initialPlan = (prepReq?.plan ?? {}) as Record<string, unknown>;
	const approvedPlanObj =
		expectedInputs?.approvedPlan &&
		typeof expectedInputs.approvedPlan === 'object' &&
		!Array.isArray(expectedInputs.approvedPlan)
			? (expectedInputs.approvedPlan as Record<string, unknown>)
			: undefined;
	const buildName =
		(typeof initialPlan.name === 'string' && initialPlan.name ? initialPlan.name : undefined) ??
		(typeof approvedPlanObj?.name === 'string' && approvedPlanObj.name ? approvedPlanObj.name : undefined);
	const targetKind =
		(typeof initialPlan.target === 'string' && initialPlan.target ? initialPlan.target : undefined) ??
		(typeof expectedInputs?.target === 'string' && expectedInputs.target ? expectedInputs.target : undefined) ??
		'page';
	const planKind =
		(typeof approvedPlanObj?.kind === 'string' && approvedPlanObj.kind ? approvedPlanObj.kind : undefined) ??
		targetKind;
	const planMode =
		(typeof initialPlan.mode === 'string' && initialPlan.mode ? initialPlan.mode : undefined) ??
		(typeof expectedInputs?.mode === 'string' && expectedInputs.mode ? expectedInputs.mode : undefined) ??
		'create';
	const planCommit = typeof validateReq?.branch === 'string' ? validateReq.branch : typeof initialPlan.from === 'string' ? initialPlan.from : undefined;
	const chosen =
		explicitTarget === 'test-part-and-eye-review' && pendingCode
			? { code: pendingCode, parts: lastLanded?.parts ?? [], round: pendingRound }
			: lastLanded ?? (explicitTarget && pendingCode ? { code: pendingCode, parts: [], round: pendingRound } : undefined);
	if (!initialPlan.item || !chosen) return undefined;
	const lastCode = chosen.code;
	const landedPartNames = chosen.parts;
	const planSha256 =
		typeof expectedInputs?.planSha256 === 'string' && expectedInputs.planSha256
			? expectedInputs.planSha256
			: undefined;
	const rebuilt = buildPreparedTargetsFromCode(
		lastCode,
		planSha256 ?? '0'.repeat(64),
		landedPartNames,
		expectedInputs?.approvedPlan
	);
	const landedPaths = rebuilt?.moduleTestResult.paths;
	const landedPartsOrdered = rebuilt?.moduleTestResult.parts ?? landedPartNames;
	const landedTarget = landedPaths?.[0] ?? (initialPlan.target as string | undefined) ?? 'page';
	const needsFreshModuleTests = stoppedAt === 'test-part-and-eye-review' || stoppedAt === 'land-wave';
	const dependencyWaves = landedPartsOrdered.map((part, waveIndex) => ({
		waveIndex,
		id: `wave-${waveIndex}`,
		items: [part]
	}));
	const waveItems = landedPartsOrdered.map((part, waveIndex) => ({
		id: `wave-${waveIndex}-0-${part.toLowerCase()}`,
		name: part,
		task: part,
		item: part,
		waveIndex,
		queue: 'ui-wave-pool',
		status: 'queued',
		dependsOn: waveIndex === 0 ? [] : [`wave-${waveIndex - 1}-0-${landedPartsOrdered[waveIndex - 1].toLowerCase()}`],
		position: 0
	}));
	const waveWork = {
		queue: 'ui-wave-pool',
		totalWaves: waveItems.length,
		totalItems: waveItems.length,
		waves: waveItems.map((w) => ({
			waveIndex: w.waveIndex,
			id: `wave-${w.waveIndex}`,
			items: [w.name],
			queuedCount: 1,
			dependsOn: w.dependsOn,
			work: [w]
		})),
		items: waveItems
	};
	const settledPlan = {
		...initialPlan,
		...(buildName ? { name: buildName } : {}),
		parts: landedPartsOrdered,
		remainingParts: landedPartsOrdered,
		remainingPartNames: landedPartsOrdered,
		plannedParts: landedPartsOrdered,
		plannedPartNames: landedPartsOrdered
	};
	const bag: FactoryJsonRecord = {
		...(buildName ? { name: buildName, buildName } : {}),
		item: initialPlan.item,
		trackerItem: initialPlan.item,
		target: targetKind,
		kind: planKind,
		mode: planMode,
		...(planCommit ? { planCommit, from: planCommit } : {}),
		...(planSha256 ? { planSha256 } : {}),
		'ui-part-code': lastCode,
		'initial-receipt': initialPlan,
		'tracker-item': { id: initialPlan.item, item: initialPlan.item },
		'settled-plan': settledPlan,
		'dependency-waves': dependencyWaves,
		'wave-work': waveWork,
		'validated-request': {
			item: initialPlan.item,
			...(buildName ? { name: buildName, buildName } : {}),
			branch: initialPlan.branch ?? `build/${String(initialPlan.item)}`,
			target: targetKind,
			mock: false
		},
		'landed-parts': {
			branch: initialPlan.branch ?? `build/${String(initialPlan.item)}`,
			remote: 'origin',
			target: landedTarget,
			parts: landedPartsOrdered,
			...(landedPaths ? { paths: landedPaths } : {}),
			...(rebuilt
				? {
						codeSha256: rebuilt.moduleTestResult.codeSha256,
						planSha256: rebuilt.moduleTestResult.planSha256
					}
				: {}),
			updated: landedPartsOrdered.length
		},
		...(rebuilt
			? {
					'prepared-targets': rebuilt.prepared,
					'judge-rows': rebuilt.judgeRows,
					...(needsFreshModuleTests ? {} : { 'module-test-result': rebuilt.moduleTestResult })
				}
			: {}),
		...(stoppedAt === 'finish-build'
			? { 'test-factory-result': { ok: true, passed: true, status: 'passed' } }
			: {}),
		...(receipt.reusedComponents?.length ? { reusedComponents: receipt.reusedComponents } : {})
	};
	const oldCommit = readSummaryCliCommit(outDir) ?? planCommit;
	const hashes = extractHashes(bag);
	return {
		version: 1,
		name,
		flow,
		stoppedAt,
		errorCode: 'POST_LAND_RESUME',
		...(needsFreshModuleTests ? { needsFreshModuleTests: true } : {}),
		resumeReason: `resumed from ${stoppedAt} via verified run-receipt.json using last stored source (round ${chosen.round}, codeSha256=${hashes.codeSha256?.slice(0, 12) ?? 'none'}; no old screenshots reused)`,
		...(oldCommit ? { oldCommit } : {}),
		hashes,
		receipts: priorStepIds.map((id) => lastPassedByStep.get(id)!),
		bag
	};
}

function applyResumeFromOverride(
	name: string,
	saved: FactoryLimitResumeState,
	flowSteps: readonly string[],
	resumeFrom?: string,
	coordinatorFindings?: string
): FactoryLimitResumeState {
	if (!resumeFrom) {
		if (!coordinatorFindings) return saved;
		return {
			...saved,
			resumeReason: `${saved.resumeReason ?? `resumed from ${saved.stoppedAt}`} (coordinator review)`
		};
	}
	const targetIdx = flowSteps.indexOf(resumeFrom);
	if (targetIdx < 0) {
		throw new ExpectedCliError(`Cannot resume ${name}: unknown --from step "${resumeFrom}" for flow ${saved.flow}.`);
	}
	const passedSteps = new Set(saved.receipts.filter((r) => r.status === 'passed').map((r) => r.stepId));
	for (let i = 0; i < targetIdx; i += 1) {
		const priorId = flowSteps[i];
		if (!passedSteps.has(priorId)) {
			throw new ExpectedCliError(
				`Cannot resume ${name} from ${resumeFrom}: prior step ${priorId} has not passed (cannot skip forward).`
			);
		}
	}
	const keptReceipts = saved.receipts.filter((r) => {
		const idx = flowSteps.indexOf(r.stepId);
		return idx >= 0 && idx < targetIdx;
	});
	const suffix = coordinatorFindings ? ' with coordinator review' : '';
	return {
		...saved,
		stoppedAt: resumeFrom,
		resumeReason: `reopened at ${resumeFrom}${suffix} (codeSha256=${saved.hashes?.codeSha256?.slice(0, 12) ?? 'none'})`,
		receipts: keptReceipts
	};
}

export function loadLimitResumeState(
	outDir: string,
	name: string,
	flow: string,
	flowSteps: readonly string[],
	expectedInputs?: Record<string, unknown>,
	opts?: { resumeFrom?: string; coordinatorFindings?: string }
): FactoryLimitResumeState {
	const file = join(outDir, RESUME_STATE_FILE);
	if (!existsSync(file)) {
		const reconstructed = reconstructPostLandFromReceipt(
			outDir,
			name,
			flow,
			flowSteps,
			expectedInputs,
			opts?.resumeFrom
		);
		if (reconstructed) {
			verifyResumeHashes(name, reconstructed, expectedInputs);
			return applyResumeFromOverride(name, reconstructed, flowSteps, opts?.resumeFrom, opts?.coordinatorFindings);
		}
		throw new ExpectedCliError(
			`Cannot resume ${name}: no checkpoint (${RESUME_STATE_FILE}) in ${outDir}. Only steps stopped by E_MODEL_LIMIT or UIBuildFactory build/test/land steps are resumable.`
		);
	}
	let parsed: Partial<FactoryLimitResumeState>;
	try {
		parsed = JSON.parse(readFileSync(file, 'utf8'));
	} catch {
		throw new ExpectedCliError(`Cannot resume ${name}: invalid ${RESUME_STATE_FILE}.`);
	}
	const isUiBuildStep =
		name === 'UIBuildFactory' &&
		typeof parsed.stoppedAt === 'string' &&
		UI_BUILD_RESUME_STEPS.has(parsed.stoppedAt);
	const isPostLand =
		name === 'UIBuildFactory' &&
		typeof parsed.stoppedAt === 'string' &&
		POST_LAND_RESUME_STEPS.has(parsed.stoppedAt);
	const validReason =
		typeof parsed.errorCode === 'string' &&
		(LIMIT_CODES.has(parsed.errorCode) || isPostLand || (isUiBuildStep && parsed.errorCode === 'UI_BUILD_RESUME'));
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
	const landed = saved.bag['landed-parts'] as Record<string, unknown> | undefined;
	const modRes = saved.bag['module-test-result'] as Record<string, unknown> | undefined;
	const savedCode = typeof saved.bag['ui-part-code'] === 'string' ? saved.bag['ui-part-code'] : undefined;
	if (
		isPostLand &&
		landed &&
		!Array.isArray(landed.paths) &&
		modRes &&
		Array.isArray(modRes.paths) &&
		modRes.paths.length > 0 &&
		savedCode &&
		modRes.codeSha256 === sha256(savedCode)
	) {
		saved.bag['landed-parts'] = {
			...landed,
			target: modRes.paths[0],
			paths: [...modRes.paths],
			parts: Array.isArray(modRes.parts) ? [...modRes.parts] : landed.parts,
			codeSha256: modRes.codeSha256,
			planSha256: modRes.planSha256
		};
	}
	if (isPostLand && Array.isArray(saved.bag['prepared-targets'])) {
		const planSource = expectedInputs?.approvedPlan ?? saved.bag.approvedPlan;
		const hydrated = (saved.bag['prepared-targets'] as Array<Record<string, unknown>>).map((row) => {
			if (
				typeof row.path === 'string' &&
				typeof row.part === 'string' &&
				row.content === row.part &&
				/^packages\/(?:reports|hub)\/src\/built\/pages\/Hub[A-Z]\w*Page\.svelte$/.test(row.path)
			) {
				return { ...row, content: targetContentFromPlan(row.part, row.path, planSource) };
			}
			return row;
		});
		saved.bag['prepared-targets'] = hydrated;
		saved.bag['judge-rows'] = hydrated.map((row) => ({ ...row, status: 'pending-review' }));
	}
	return applyResumeFromOverride(name, saved, flowSteps, opts?.resumeFrom, opts?.coordinatorFindings);
}
