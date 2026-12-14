import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface VerifiedReceiptInfo {
	page: string;
	receiptPath: string;
	runTime: string;
	mtimeMs: number;
	model: string;
	fullPassed: boolean;
	stoppedAt: string;
	codeSha256: string;
	files: Array<{ path: string; content: string }>;
}

function sha256Hex(text: string): string {
	return createHash('sha256').update(text).digest('hex');
}

function readPassedTestFactoryCodeSha(receiptPath: string): string | null {
	const tfLivePath = join(dirname(receiptPath), 'sub-factories/TestFactory/live/run-receipt.json');
	if (!existsSync(tfLivePath)) return null;
	try {
		const rawText = readFileSync(tfLivePath, 'utf8');
		const tfLive = JSON.parse(rawText);
		if (tfLive?.status !== 'passed') return null;
		const match = rawText.match(/"codeSha256"\s*:\s*"([a-f0-9]{64})"/);
		return match ? match[1] : null;
	} catch {
		return null;
	}
}

/**
 * Parse a UIBuildFactory run-receipt.json and select the LAST landed module bundle.
 * When `requireFullPass` is true (or `raw.status === 'passed'`), verifies that
 * `sha256(part)` equals the `codeSha256` proven by the passed live TestFactory
 * sub-receipt; throws on any mismatch so untested round-1 sources can never ship.
 */
export function parseVerifiedReceipt(
	page: string,
	receiptPath: string,
	runTime: string,
	requireFullPass = false
): VerifiedReceiptInfo | null {
	if (!existsSync(receiptPath)) return null;
	const raw = JSON.parse(readFileSync(receiptPath, 'utf8'));
	const fullPassed = raw.status === 'passed';
	if (requireFullPass && !fullPassed) return null;

	const modActions = (raw.actions ?? []).filter(
		(a: any) => a?.action === 'module-tests:invoke' && typeof a?.request?.part === 'string'
	);
	if (modActions.length === 0) {
		if (requireFullPass) {
			throw new Error(`${page} (${receiptPath}): passed receipt has no module-tests:invoke bundle`);
		}
		return null;
	}

	let selectedAction = modActions[modActions.length - 1];
	let codeSha256 = sha256Hex(selectedAction.request.part);

	if (fullPassed || requireFullPass) {
		const testedSha = readPassedTestFactoryCodeSha(receiptPath);
		if (!testedSha) {
			throw new Error(
				`${page} (${receiptPath}): missing passed TestFactory/live/run-receipt.json codeSha256`
			);
		}
		const matching = modActions.filter((a: any) => sha256Hex(a.request.part) === testedSha);
		if (matching.length === 0) {
			throw new Error(
				`${page} (${receiptPath}): no module-tests:invoke bundle matches passed TestFactory codeSha256=${testedSha.slice(0, 12)} (last=${codeSha256.slice(0, 12)})`
			);
		}
		selectedAction = matching[matching.length - 1];
		codeSha256 = testedSha;
	}

	const parsed = JSON.parse(selectedAction.request.part);
	if (!Array.isArray(parsed.files) || parsed.files.length === 0) return null;

	const codeSteps = (raw.steps ?? []).filter((s: any) => s.stepId === 'code-part');
	const lastCode = codeSteps[codeSteps.length - 1];
	const model = lastCode?.winningModel ?? lastCode?.passedRung?.model ?? raw.uiWiring?.model ?? 'unknown';

	return {
		page,
		receiptPath,
		runTime,
		mtimeMs: statSync(receiptPath).mtimeMs,
		model,
		fullPassed,
		stoppedAt: raw.stoppedAt ?? raw.status ?? 'unknown',
		codeSha256,
		files: parsed.files
	};
}
