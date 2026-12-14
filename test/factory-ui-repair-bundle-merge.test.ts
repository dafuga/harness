import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import {
	formatRequiredFilesPrompt,
	mergeUiBundleFiles,
	requiredBundlePaths,
	resolveAcceptedCatalogFiles
} from '../src/commands/development-tooling/factory-command/uiWiringBundleMerge';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = process.cwd();
const PIN_PATH = join(ROOT, 'output/ember/opus/pins/TasksBoard.input.json');
const REJECTED_DIR = join(ROOT, 'output/ember/opus/builds/103645/TasksBoard/rejected');

const TB_PATH = 'packages/reports/src/built/components/TasksBoard.svelte';
const TC_PATH = 'packages/reports/src/built/components/TaskCard.svelte';
const AF_PATH = 'packages/reports/src/built/components/AskAnswerForm.svelte';

function loadTasksBoardPlan() {
	const pin = JSON.parse(readFileSync(PIN_PATH, 'utf8'));
	return pin.approvedPlan?.uiWiring ?? pin.uiWiring;
}

function readRejectedFile(attempt: number, relPath: string): string {
	return readFileSync(join(REJECTED_DIR, String(attempt), relPath), 'utf8');
}

describe('TasksBoard 103645 repair bundle merge, base selection, accepted reuse, and bound-field label prefix', () => {
	it('keeps unchanged files from rejected/3 when rejected/4 only returns TasksBoard (no missing-file monolith errors)', () => {
		const plan = loadTasksBoardPlan();
		const r3Map = new Map<string, string>([
			[TB_PATH, readRejectedFile(3, TB_PATH)],
			[TC_PATH, readRejectedFile(3, TC_PATH)],
			[AF_PATH, readRejectedFile(3, AF_PATH)]
		]);
		const r4OnlyJson = JSON.stringify({
			files: [{ path: TB_PATH, content: readRejectedFile(4, TB_PATH) }]
		});

		// Without merge: rejected/4 alone fails with missing catalog component files.
		const unmergedIssues = verifyUi(plan, r4OnlyJson);
		expect(unmergedIssues.some((i) => /missing catalog component file TaskCard/i.test(i))).toBe(true);
		expect(unmergedIssues.some((i) => /missing catalog component file AskAnswerForm/i.test(i))).toBe(true);

		// With merge: TaskCard and AskAnswerForm are carried over from rejected/3.
		const merged = mergeUiBundleFiles(r3Map, r4OnlyJson);
		expect(merged).not.toBeNull();
		expect(merged!.returnedPaths).toEqual([TB_PATH]);
		expect(merged!.carriedOverPaths.sort()).toEqual([AF_PATH, TC_PATH]);

		const mergedIssues = verifyUi(plan, merged!.mergedJson);
		expect(mergedIssues.filter((i) => /monolith|missing catalog component file|Missing component/i.test(i))).toEqual([]);
		// Fixed label "Answer:" in front of dynamic pendingAnswer/localPending value is allowed.
		expect(mergedIssues.filter((i) => /Bound field "pendingAnswer"/i.test(i))).toEqual([]);
	});

	it('still reports missing catalog files when NO attempt ever delivered them (rejected/0 alone)', () => {
		const plan = loadTasksBoardPlan();
		const r0Json = JSON.stringify({
			files: [{ path: TB_PATH, content: readRejectedFile(0, TB_PATH) }]
		});
		const merged = mergeUiBundleFiles(new Map(), r0Json);
		const issues = verifyUi(plan, merged!.mergedJson);
		expect(issues.some((i) => /missing catalog component file TaskCard/i.test(i))).toBe(true);
		expect(issues.some((i) => /missing catalog component file AskAnswerForm/i.test(i))).toBe(true);
	});

	it('reuses accepted AskAnswerForm (exact 13-prop contract match) on attempt 0, but NOT TaskCard (new ask prop)', () => {
		const plan = loadTasksBoardPlan();
		const seeded = resolveAcceptedCatalogFiles(ROOT, plan);
		expect(seeded.has(AF_PATH)).toBe(true);
		expect(seeded.get(AF_PATH)?.sourceBuild).toBe('100240/NeedsYouAnswer');
		expect(seeded.has(TC_PATH)).toBe(false);

		const prompt = formatRequiredFilesPrompt(requiredBundlePaths(plan), seeded);
		expect(prompt).toContain(TB_PATH);
		expect(prompt).toContain(TC_PATH);
		expect(prompt).toContain(AF_PATH);
		expect(prompt).toContain('Missing from the catalog');
		expect(prompt).toContain('Already provided as given files');
	});

	it('chooses the repair base by fewest findings (not last attempt) and lists existing files in the repair prompt', async () => {
		const prompts: string[] = [];
		const bestCodesSeen: Array<string | undefined> = [];
		const makeOut = (tag: string) => ({
			'ui-part-code': JSON.stringify({
				files: [
					{ path: TB_PATH, content: `<!-- ${tag}-tb -->` },
					{ path: TC_PATH, content: `<!-- ${tag}-tc -->` },
					{ path: AF_PATH, content: `<!-- ${tag}-af -->` }
				]
			})
		});

		const res = await repairUiCode(
			'BASE_PROMPT',
			async (prompt, attempt, bestOutput) => {
				prompts.push(prompt);
				bestCodesSeen.push(bestOutput ? (bestOutput as { 'ui-part-code': string })['ui-part-code'] : undefined);
				if (attempt === 0) return { output: makeOut('a0'), issues: ['e1', 'e2', 'e3', 'e4', 'e5'] };
				if (attempt === 1) return { output: makeOut('a1-best'), issues: ['e1', 'e2'] };
				// Attempt 2 fixes e1/e2 (all previous) but introduces 4 new issues -> worse than a1-best!
				if (attempt === 2) return { output: makeOut('a2-worse'), issues: ['n1', 'n2', 'n3', 'n4'] };
				return { output: makeOut('a3-clean'), issues: [] };
			},
			2,
			6
		);

		expect(res.issues).toEqual([]);
		// Attempt 3 must repair from a1-best (2 findings), NOT a2-worse (4 findings).
		expect(bestCodesSeen[3]).toContain('a1-best-tb');
		expect(prompts[3]).toContain('a1-best-tb');
		expect(prompts[3]).toContain('Files currently in the base bundle (kept unchanged if you omit them):');
		expect(prompts[3]).toContain(`- ${TB_PATH}`);
		expect(prompts[3]).toContain(`- ${TC_PATH}`);
		expect(prompts[3]).toContain(`- ${AF_PATH}`);
		expect(prompts[3]).toContain('Return ONLY the files you change');
	});

	it('still rejects static hardcoded text with no dynamic expression on div.tb-toast', () => {
		const plan = loadTasksBoardPlan();
		const staticTb = readRejectedFile(3, TB_PATH).replace(
			'<div class="tb-toast" data-field="pendingAnswer"><span>Answer: {pendingAnswer.optionLabel}<span class="sr-only">{pendingAnswer.itemId}</span></span>',
			'<div class="tb-toast" data-field="pendingAnswer"><span>Answer: Approve deploy</span>'
		);
		const bundle = JSON.stringify({
			files: [
				{ path: TB_PATH, content: staticTb },
				{ path: TC_PATH, content: readRejectedFile(3, TC_PATH) },
				{ path: AF_PATH, content: readRejectedFile(3, AF_PATH) }
			]
		});
		const issues = verifyUi(plan, bundle);
		expect(issues.some((i) => /Bound field "pendingAnswer".*renders static literal text/i.test(i))).toBe(true);
	});
});
