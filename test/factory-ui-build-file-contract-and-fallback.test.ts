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

const TB_SVELTE = `<script lang="ts">\n\timport TaskCard from './TaskCard.svelte';\n\timport AskAnswerForm from './AskAnswerForm.svelte';\n\tlet { columns = [] }: { columns?: unknown[] } = $props();\n</script>\n<section data-part="TasksBoard"><TaskCard /><AskAnswerForm /></section>\n`;
const TC_SVELTE = `<script lang="ts">\n\tlet { task = null }: { task?: unknown } = $props();\n</script>\n<article data-part="TaskCard">{String(task ?? '')}</article>\n`;
const AF_SVELTE = `<script lang="ts">\n\tlet { question = '' }: { question?: string } = $props();\n</script>\n<form data-part="AskAnswerForm"><p>{question}</p></form>\n`;

function makeTasksBoardPlan() {
	return {
		version: 1,
		target: 'TasksBoard',
		kind: 'component',
		inventory: [],
		bindings: [
			{ kind: 'field', selector: 'section[data-part="TasksBoard"]', label: 'Columns', component: TB_PATH, prop: 'columns', factory: 'ReadTasksBoard', step: 'read-tasks-board', port: 'columns', apiRequest: 'GET /api/tasks-board' },
			{ kind: 'field', selector: 'article[data-part="TaskCard"]', label: 'Task', component: TC_PATH, prop: 'task', factory: 'ui-local', step: 'task', port: 'task', apiRequest: 'local only' },
			{ kind: 'field', selector: 'form[data-part="AskAnswerForm"]', label: 'Question', component: AF_PATH, prop: 'question', factory: 'ui-local', step: 'question', port: 'question', apiRequest: 'local only' }
		],
		states: [],
		issues: []
	};
}

describe('single build file contract, cross-model merge, monotonic rejected/N, and all-pin consistency', () => {
	it('resolves TasksBoard + sub-parts + locked chat blocks from ONE contract and eliminates Unexpected-file vs monolith conflict', async () => {
		const plan = makeTasksBoardPlan();
		const preparedOnlyBoard = [{ part: 'TasksBoard', path: TB_PATH }];
		const contract = resolveBuildFileContract({ plan, preparedTargets: preparedOnlyBoard });

		expect(contract.requiredPaths).toEqual([TB_PATH, TC_PATH, AF_PATH]);
		expect(contract.allowedPaths.has(TC_PATH)).toBe(true);
		expect(contract.allowedPaths.has(AF_PATH)).toBe(true);
		expect(contract.subPartPaths).toEqual([TC_PATH, AF_PATH]);

		const r2Bundle = JSON.stringify({
			files: [
				{ path: TB_PATH, content: TB_SVELTE },
				{ path: TC_PATH, content: TC_SVELTE },
				{ path: AF_PATH, content: AF_SVELTE }
			]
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
				[TB_PATH, TB_SVELTE],
				[TC_PATH, TC_SVELTE],
				[AF_PATH, AF_SVELTE]
			]);

			// Hydrogen fallback returns ONLY TasksBoard -> merged bundle keeps TaskCard & AskAnswerForm intact.
			const hydroOnly = JSON.stringify({
				files: [{ path: TB_PATH, content: TB_SVELTE.replace('TasksBoard', 'TasksBoard-h0') }]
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

	it('passes preflight consistency check (all code checks including module check) with 0 file-contract contradictions', async () => {
		const pinsDir = join(ROOT, 'output/ember/opus/pins');
		const pinFiles = existsSync(pinsDir)
			? readdirSync(pinsDir).filter((f) => f.endsWith('.input.json'))
			: [];
		const cases: Array<{ name: string; planCommit?: string; planSha256?: string; approvedPlan: Record<string, unknown> }> =
			pinFiles.length > 0
				? pinFiles.map((file) => {
						const pin = JSON.parse(readFileSync(join(pinsDir, file), 'utf8'));
						return {
							name: file,
							planCommit: pin.planCommit,
							planSha256: pin.planSha256,
							approvedPlan: pin.approvedPlan
						};
					})
				: [
						{
							name: 'TasksBoard.fixture',
							approvedPlan: {
								schemaVersion: 1,
								name: 'TasksBoard',
								kind: 'component',
								parts: ['TasksBoard'],
								sections: [{ id: 'TasksBoard', path: TB_PATH, componentName: 'TasksBoard', sharedDependencies: [] }],
								shared: [],
								uiWiring: makeTasksBoardPlan()
							}
						}
					];
		const contradictions: string[] = [];
		for (const item of cases) {
			const res = await runPinPreflight({
				root: ROOT,
				page: item.name.replace(/\.(?:input\.json|fixture)$/, ''),
				planCommit: item.planCommit,
				planSha256: item.planSha256,
				approvedPlan: item.approvedPlan
			});
			for (const issue of res.issues) {
				if (/Unexpected file in ui-part-code|Missing required file in ui-part-code|bundle is a monolith/i.test(issue)) {
					contradictions.push(`${item.name}: ${issue}`);
				}
			}
		}
		expect(contradictions).toEqual([]);
	});
});
