// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunStepReceipt } from './factoryRun.types';

export const RESUME_STATE_FILE = 'resume-state.json';
const LIMIT_CODES = new Set(['E_MODEL_LIMIT', 'E_MUSE_RATE_LIMIT', 'E_RATE_LIMIT']);
const LIMIT_TEXT_RE = /\b(?:E_MODEL_LIMIT|E_MUSE_RATE_LIMIT|E_RATE_LIMIT)\b/;

export interface FactoryLimitResumeState {
	version: 1;
	name: string;
	flow: string;
	stoppedAt: string;
	errorCode: string;
	receipts: FactoryRunStepReceipt[];
	bag: FactoryJsonRecord;
}

/** True only when the failed step stopped because of a model/rate limit. */
export function isLimitStepFailure(receipt: FactoryRunStepReceipt | undefined): boolean {
	if (!receipt || receipt.status !== 'failed') return false;
	if (receipt.errorCode && LIMIT_CODES.has(receipt.errorCode)) return true;
	return typeof receipt.error === 'string' && LIMIT_TEXT_RE.test(receipt.error);
}

function limitCodeOf(receipt: FactoryRunStepReceipt): string {
	if (receipt.errorCode && LIMIT_CODES.has(receipt.errorCode)) return receipt.errorCode;
	const match = typeof receipt.error === 'string' ? LIMIT_TEXT_RE.exec(receipt.error) : null;
	return match?.[0] ?? 'E_MODEL_LIMIT';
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
	const payload: FactoryLimitResumeState = {
		version: 1,
		name: state.name,
		flow: state.flow,
		stoppedAt: state.stoppedAt,
		errorCode: limitCodeOf(state.failedReceipt),
		receipts: state.priorReceipts,
		bag: jsonSafeBag(state.bag)
	};
	writeFileSync(join(outDir, RESUME_STATE_FILE), `${JSON.stringify(payload, null, '\t')}\n`);
}

export function clearLimitResumeState(outDir: string): void {
	const file = join(outDir, RESUME_STATE_FILE);
	if (existsSync(file)) rmSync(file, { force: true });
}

export function loadLimitResumeState(
	outDir: string,
	name: string,
	flow: string,
	flowSteps: readonly string[]
): FactoryLimitResumeState {
	const file = join(outDir, RESUME_STATE_FILE);
	if (!existsSync(file)) {
		throw new ExpectedCliError(
			`Cannot resume ${name}: no limit-only checkpoint (${RESUME_STATE_FILE}) in ${outDir}. Only steps stopped by E_MODEL_LIMIT are resumable.`
		);
	}
	let parsed: Partial<FactoryLimitResumeState>;
	try {
		parsed = JSON.parse(readFileSync(file, 'utf8'));
	} catch {
		throw new ExpectedCliError(`Cannot resume ${name}: invalid ${RESUME_STATE_FILE}.`);
	}
	if (
		parsed.version !== 1 ||
		parsed.name !== name ||
		parsed.flow !== flow ||
		typeof parsed.stoppedAt !== 'string' ||
		!flowSteps.includes(parsed.stoppedAt) ||
		typeof parsed.errorCode !== 'string' ||
		!LIMIT_CODES.has(parsed.errorCode) ||
		!Array.isArray(parsed.receipts) ||
		!parsed.bag ||
		typeof parsed.bag !== 'object'
	) {
		throw new ExpectedCliError(
			`Cannot resume ${name}: checkpoint does not match flow ${flow} or was not stopped by a model limit.`
		);
	}
	return parsed as FactoryLimitResumeState;
}
