// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunStepReceipt } from './factoryRun.types';
import type { FactoryLimitResumeState, FactoryResumeHashes } from './factoryRunResume.types';
import { POST_LAND_RESUME_STEPS, reconstructPostLandFromReceipt } from './factoryRunResumeReceipt';
import { extractHashes, hydratePostLandBag, jsonSafeBag, reviveJsonSafeBag, sha256 } from './factoryRunResumeTargets';

export type { FactoryLimitResumeState, FactoryResumeHashes };

export const RESUME_STATE_FILE = 'resume-state.json';

const LIMIT_CODES = new Set(['E_MODEL_LIMIT', 'E_MUSE_RATE_LIMIT', 'E_RATE_LIMIT', 'RATE_LIMITED', 'PROVIDER_DOWN', 'E_HOST_VERIFICATION_FAILED', 'HOST_UNREACHABLE']);
const LIMIT_TEXT_RE = /\b(?:E_MODEL_LIMIT|E_MUSE_RATE_LIMIT|E_RATE_LIMIT|RATE_LIMITED|PROVIDER_DOWN|E_HOST_VERIFICATION_FAILED|HOST_UNREACHABLE)\b|Cannot verify transport target|MB2 not reachable/i;
const UI_BUILD_RESUME_STEPS = new Set([
	'code-part',
	'run-module-unit-tests',
	'test-part-and-eye-review',
	'land-wave',
	'run-test-factory',
	'finish-build'
]);

/** Return a fresh `resume-<HHMMSS>` folder (sibling when resuming a resume-* dir) so resuming never overwrites any prior run-receipt.json. */
export function resumeOutputDir(baseDir: string, now = new Date()): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	const stamp = `${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
	const parent = basename(baseDir).startsWith('resume-') ? dirname(baseDir) : baseDir;
	let candidate = join(parent, `resume-${stamp}`);
	for (let i = 1; existsSync(candidate); i++) {
		candidate = join(parent, `resume-${stamp}-${i}`);
	}
	return candidate;
}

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

function applyResumeFromOverride(
	name: string,
	saved: FactoryLimitResumeState,
	flowSteps: readonly string[],
	resumeFrom?: string,
	coordinatorFindings?: string
): FactoryLimitResumeState {
	if (!resumeFrom) {
		return coordinatorFindings
			? { ...saved, resumeReason: `${saved.resumeReason ?? `resumed from ${saved.stoppedAt}`} (coordinator review)` }
			: saved;
	}
	const targetIdx = flowSteps.indexOf(resumeFrom);
	if (targetIdx < 0) {
		throw new ExpectedCliError(`Cannot resume ${name}: unknown --from step "${resumeFrom}" for flow ${saved.flow}.`);
	}
	const passedSteps = new Set(saved.receipts.filter((r) => r.status === 'passed').map((r) => r.stepId));
	for (let i = 0; i < targetIdx; i += 1) {
		if (!passedSteps.has(flowSteps[i])) {
			throw new ExpectedCliError(
				`Cannot resume ${name} from ${resumeFrom}: prior step ${flowSteps[i]} has not passed (cannot skip forward).`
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
		const reconstructed = reconstructPostLandFromReceipt(outDir, name, flow, flowSteps, expectedInputs, opts?.resumeFrom);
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
	const isUiBuildStep = name === 'UIBuildFactory' && typeof parsed.stoppedAt === 'string' && UI_BUILD_RESUME_STEPS.has(parsed.stoppedAt);
	const isPostLand = name === 'UIBuildFactory' && typeof parsed.stoppedAt === 'string' && POST_LAND_RESUME_STEPS.has(parsed.stoppedAt);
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
		throw new ExpectedCliError(`Cannot resume ${name}: checkpoint does not match flow ${flow} or is not a resumable step.`);
	}
	const saved: FactoryLimitResumeState = {
		...(parsed as FactoryLimitResumeState),
		bag: reviveJsonSafeBag(parsed.bag as FactoryJsonRecord)
	};
	verifyResumeHashes(name, saved, expectedInputs);
	if (isPostLand) hydratePostLandBag(saved, expectedInputs);
	return applyResumeFromOverride(name, saved, flowSteps, opts?.resumeFrom, opts?.coordinatorFindings);
}
