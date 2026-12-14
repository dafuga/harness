import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { readReceiptWithCorrection } from './factoryRunReceiptRead';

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

function resumeChainDirs(receiptPath: string): string[] {
	const dirs: string[] = [];
	const seen = new Set<string>();
	const add = (d: string) => {
		if (!seen.has(d)) {
			seen.add(d);
			dirs.push(d);
		}
	};
	let cur = dirname(receiptPath);
	while (true) {
		add(cur);
		if (!basename(cur).startsWith('resume-')) break;
		const parent = dirname(cur);
		if (parent === cur) break;
		// Include earlier sibling resume-* folders (newest first) for resumes whose code lives in a sibling resume
		const curName = basename(cur);
		try {
			const siblings = readdirSync(parent, { withFileTypes: true })
				.filter((e) => e.isDirectory() && e.name.startsWith('resume-') && e.name < curName)
				.map((e) => e.name)
				.sort()
				.reverse();
			for (const s of siblings) add(join(parent, s));
		} catch {
			// ignore unreadable parent
		}
		cur = parent;
	}
	return dirs;
}

function readPassedTestFactoryCodeSha(receiptPath: string): string | null {
	for (const dir of resumeChainDirs(receiptPath)) {
		const tfLivePath = join(dir, 'sub-factories/TestFactory/live/run-receipt.json');
		if (!existsSync(tfLivePath)) continue;
		try {
			const rawText = readFileSync(tfLivePath, 'utf8');
			const tfLive = JSON.parse(rawText);
			if (tfLive?.status !== 'passed') continue;
			const match = rawText.match(/"codeSha256"\s*:\s*"([a-f0-9]{64})"/);
			if (match) return match[1];
		} catch {
			// continue up resume chain
		}
	}
	return null;
}

/** Recursively collect run-receipt.json paths under `<run>/<Page>/` (including nested `resume-*` folders, excluding `sub-factories`). */
export function collectReceiptPathsUnder(rootDir: string): string[] {
	if (!existsSync(rootDir)) return [];
	const out: string[] = [];
	const stack = [rootDir];
	while (stack.length > 0) {
		const cur = stack.pop()!;
		const direct = join(cur, 'run-receipt.json');
		if (existsSync(direct)) out.push(direct);
		for (const entry of readdirSync(cur, { withFileTypes: true })) {
			if (!entry.isDirectory()) continue;
			if (entry.name.startsWith('resume-')) {
				stack.push(join(cur, entry.name));
			}
		}
	}
	return out;
}

/**
 * Parse a UIBuildFactory run-receipt.json and select the LAST landed module bundle.
 * Supports nested `resume-*` directories by walking up the resume chain for ancestor
 * `module-tests:invoke` bundles and passed `TestFactory/live/run-receipt.json` proofs.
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
	const raw = readReceiptWithCorrection<any>(receiptPath);
	const fullPassed = raw.status === 'passed';
	if (requireFullPass && !fullPassed) return null;

	const chainRaws: Array<{ dir: string; raw: any }> = [];
	for (const dir of resumeChainDirs(receiptPath)) {
		const p = join(dir, 'run-receipt.json');
		if (!existsSync(p)) continue;
		chainRaws.push({ dir, raw: dir === dirname(receiptPath) ? raw : readReceiptWithCorrection<any>(p) });
	}

	const modActions: any[] = [];
	for (const entry of chainRaws) {
		const found = (entry.raw.actions ?? []).filter(
			(a: any) => a?.action === 'module-tests:invoke' && typeof a?.request?.part === 'string'
		);
		modActions.push(...found);
	}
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

	let model = 'unknown';
	for (const entry of chainRaws) {
		const codeSteps = (entry.raw.steps ?? []).filter((s: any) => s.stepId === 'code-part');
		const lastCode = codeSteps[codeSteps.length - 1];
		const m = lastCode?.winningModel ?? lastCode?.passedRung?.model ?? entry.raw.uiWiring?.model;
		if (m) {
			model = m;
			break;
		}
	}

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
