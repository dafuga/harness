import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { uiModuleCheckIssues } from '../src/commands/development-tooling/factory-command/moduleUnitTestUiCheck';
import { resolveBuildFileContract } from '../src/commands/development-tooling/factory-command/uiWiringBuildFiles';
import { runPinPreflight } from '../src/commands/development-tooling/factory-command/uiWiringPinPreflight';
import { saveRejectedAttempt } from '../src/commands/development-tooling/factory-command/uiWiringRunBuild';
import { mergeUiBundleFiles } from '../src/commands/development-tooling/factory-command/uiWiringBundleMerge';
import { withTempDir } from './support/temporary';

const ROOT = process.cwd();
const TB_PATH = 'packages/reports/src/built/components/TasksBoard.svelte';
const TC_PATH = 'packages/reports/src/built/components/TaskCard.svelte';
const AF_PATH = 'packages/reports/src/built/components/AskAnswerForm.svelte';
const R111005_DIR = join(ROOT, 'output/ember/opus/builds/111005/TasksBoard/rejected');

function loadTasksBoardPlan() {
	const pin = JSON.parse(readFileSync(join(ROOT, 'output/ember/opus/pins/TasksBoard.input.json'), 'utf8'));
	return pin.approvedPlan?.uiWiring ?? pin.uiWiring;
}

describe('single build file contract, cross-model merge, monotonic rejected/N, and all-pin consistency', () => {
	it('resolves TasksBoard + sub-parts + locked chat blocks from ONE contract and eliminates Unexpected-file vs monolith conflict on 111005', async () => {
		const plan = loadTasksBoardPlan();
		const preparedOnlyBoard = [{ part: 'TasksBoard', path: TB_PATH }];
		const contract = resolveBuildFileContract({ plan, preparedTargets: preparedOnlyBoard });

		expect(contract.requiredPaths).toEqual([TB_PATH, TC_PATH, AF_PATH]);
		expect(contract.allowedPaths.has(TC_PATH)).toBe(true);
		expect(contract.allowedPaths.has(AF_PATH)).toBe(true);
		expect(contract.subPartPaths).toEqual([TC_PATH, AF_PATH]);

		// Real 111005/TasksBoard/rejected/2 bundle has TasksBoard + TaskCard + AskAnswerForm.
		const r2Bundle = JSON.stringify({
			files: [TB_PATH, TC_PATH, AF_PATH].map((p) => ({
				path: p,
				content: readFileSync(join(R111005_DIR, '2', p), 'utf8')
			}))
		});

		// Without contract: module check rejected TaskCard & AskAnswerForm as "Unexpected file".
		const withoutContract = await uiModuleCheckIssues(preparedOnlyBoard, r2Bundle);
		expect(withoutContract.some((i) => /Unexpected file in ui-part-code/i.test(i))).toBe(true);

		// With unified contract: 0 "Unexpected file" errors!
		const withContract = await uiModuleCheckIssues(preparedOnlyBoard, r2Bundle, contract.partToPath);
		expect(withContract.filter((i) => /Unexpected file in ui-part-code/i.test(i))).toEqual([]);

		// Same unified contract works for chat cards with locked building blocks.
		const cardPath = 'packages/reports/src/built/components/DraftReplyCard.svelte';
		const actionBtnPath = 'packages/reports/src/built/components/ActionButton.svelte';
		const statusPillPath = 'packages/reports/src/built/components/StatusPill.svelte';
		const cardContract = resolveBuildFileContract({
			plan: { target: 'DraftReplyCard', bindings: [{ component: cardPath }] },
			preparedTargets: [{ part: 'DraftReplyCard', path: cardPath }],
			lockedPaths: new Set([actionBtnPath, statusPillPath])
		});
		expect(cardContract.allowedPaths.has(actionBtnPath)).toBe(true);
		expect(cardContract.allowedPaths.has(statusPillPath)).toBe(true);
		expect(cardContract.partToPath.get('ActionButton')).toBe(actionBtnPath);
		expect(cardContract.partToPath.get('StatusPill')).toBe(statusPillPath);
	});

	it('keeps files from Ember when Hydrogen fallback returns only TasksBoard and writes non-overlapping rejected/N with findings.json', async () => {
		await withTempDir('rejected-seq-', async (dir) => {
			const state = { nextRejectedSeq: 0 };
			const emberBundle = new Map<string, string>([
				[TB_PATH, readFileSync(join(R111005_DIR, '2', TB_PATH), 'utf8')],
				[TC_PATH, readFileSync(join(R111005_DIR, '2', TC_PATH), 'utf8')],
				[AF_PATH, readFileSync(join(R111005_DIR, '2', AF_PATH), 'utf8')]
			]);

			// Hydrogen fallback returns ONLY TasksBoard -> merged bundle keeps TaskCard & AskAnswerForm intact.
			const hydroOnly = JSON.stringify({
				files: [{ path: TB_PATH, content: readFileSync(join(R111005_DIR, '0', TB_PATH), 'utf8') }]
			});
			const merged = mergeUiBundleFiles(emberBundle, hydroOnly);
			expect(merged).not.toBeNull();
			expect([...merged!.files.keys()].sort()).toEqual([AF_PATH, TC_PATH, TB_PATH].sort());

			// Save Ember attempts 0, 1 and then Hydrogen fallback attempt 0 -> must land in rejected/0, 1, 2 (never overwrite 0!).
			const f0 = saveRejectedAttempt(dir, state, 0, JSON.stringify({ files: [{ path: TB_PATH, content: 'e0' }] }), ['err-e0'], 'muse-ember-1.1');
			const f1 = saveRejectedAttempt(dir, state, 1, JSON.stringify({ files: [{ path: TB_PATH, content: 'e1' }] }), ['err-e1'], 'muse-ember-1.1');
			const f2 = saveRejectedAttempt(dir, state, 0, merged!.mergedJson, ['err-h0'], 'gemini-4-hydrogen');

			expect(f0).toBe(join(dir, 'rejected/0'));
			expect(f1).toBe(join(dir, 'rejected/1'));
			expect(f2).toBe(join(dir, 'rejected/2'));
			expect(readFileSync(join(dir, 'rejected/0', TB_PATH), 'utf8')).toBe('e0');
			expect(readFileSync(join(dir, 'rejected/1', TB_PATH), 'utf8')).toBe('e1');
			expect(existsSync(join(dir, 'rejected/2', TC_PATH))).toBe(true);
			expect(existsSync(join(dir, 'rejected/2', AF_PATH))).toBe(true);

			const findings2 = JSON.parse(readFileSync(join(dir, 'rejected/2/findings.json'), 'utf8'));
			expect(findings2.sequence).toBe(2);
			expect(findings2.attempt).toBe(0);
			expect(findings2.model).toBe('gemini-4-hydrogen');
			expect(findings2.fileCount).toBe(3);
			expect(findings2.issues).toEqual(['err-h0']);
		});
	});

	it('passes preflight consistency check (all code checks including module check) across all pinned plans with 0 file-contract contradictions', async () => {
		const pinsDir = join(ROOT, 'output/ember/opus/pins');
		const pinFiles = readdirSync(pinsDir).filter((f) => f.endsWith('.input.json'));
		expect(pinFiles.length).toBeGreaterThan(10);
		const contradictions: string[] = [];
		for (const file of pinFiles) {
			const pin = JSON.parse(readFileSync(join(pinsDir, file), 'utf8'));
			const res = await runPinPreflight({
				root: ROOT,
				page: file.replace(/\.input\.json$/, ''),
				planCommit: pin.planCommit,
				planSha256: pin.planSha256,
				approvedPlan: pin.approvedPlan
			});
			for (const issue of res.issues) {
				if (/Unexpected file in ui-part-code|Missing required file in ui-part-code|bundle is a monolith/i.test(issue)) {
					contradictions.push(`${file}: ${issue}`);
				}
			}
		}
		expect(contradictions).toEqual([]);
	});
});
