import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import {
	formatRequiredFilesPrompt,
	mergeUiBundleFiles,
	requiredBundlePaths,
	resolveAcceptedCatalogFiles
} from '../src/commands/development-tooling/factory-command/uiWiringBundleMerge';
import type { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { z } from 'zod';
import { withTempDir } from './support/temporary';

const TB_PATH = 'packages/reports/src/built/components/TasksBoard.svelte';
const TC_PATH = 'packages/reports/src/built/components/TaskCard.svelte';
const AF_PATH = 'packages/reports/src/built/components/AskAnswerForm.svelte';

const AF_PROPS = [
	'question',
	'options',
	'confirm',
	'selected',
	'disabled',
	'onSelect',
	'freeText',
	'onFreeTextChange',
	'focusFreeText',
	'phase',
	'onSubmit',
	'onConfirm',
	'onCancelConfirm'
] as const;

function makeTasksBoardPlan(): z.infer<typeof wiring> {
	return {
		version: 1,
		target: 'TasksBoard',
		kind: 'component',
		inventory: [],
		bindings: [
			{
				kind: 'field',
				selector: 'div.tb-toast',
				label: 'Pending answer toast',
				component: TB_PATH,
				prop: 'pendingAnswer',
				factory: 'ui-local',
				step: 'pendingAnswer',
				port: 'pendingAnswer',
				apiRequest: 'local only',
				module: 'output/built-factories/ui-local/steps/pendingAnswer/pendingAnswer.ts',
				moduleSha256: null,
				definitionSha256: null
			},
			{
				kind: 'field',
				selector: 'article.task-card',
				label: 'Task item',
				component: TC_PATH,
				prop: 'task',
				factory: 'ui-local',
				step: 'task',
				port: 'task',
				apiRequest: 'local only',
				module: 'output/built-factories/ui-local/steps/task/task.ts',
				moduleSha256: null,
				definitionSha256: null
			},
			{
				kind: 'field',
				selector: 'article.task-card .ask',
				label: 'Open ask',
				component: TC_PATH,
				prop: 'ask',
				factory: 'ui-local',
				step: 'ask',
				port: 'ask',
				apiRequest: 'local only',
				module: 'output/built-factories/ui-local/steps/ask/ask.ts',
				moduleSha256: null,
				definitionSha256: null
			},
			...AF_PROPS.map((prop) => ({
				kind: 'field' as const,
				selector: `form[data-part="AskAnswerForm"] [data-prop="${prop}"]`,
				label: prop,
				component: AF_PATH,
				prop,
				factory: 'ui-local',
				step: prop,
				port: prop,
				apiRequest: 'local only',
				module: `output/built-factories/ui-local/steps/${prop}/${prop}.ts`,
				moduleSha256: null,
				definitionSha256: null
			}))
		],
		states: [],
		issues: []
	};
}

const TB_DYNAMIC = `<script lang="ts">
	import TaskCard from './TaskCard.svelte';
	import AskAnswerForm from './AskAnswerForm.svelte';
	let { pendingAnswer = null }: { pendingAnswer?: { optionLabel: string; itemId: string } | null } = $props();
</script>
<section data-part="TasksBoard">
	{#if pendingAnswer}
		<div class="tb-toast" data-field="pendingAnswer"><span>Answer: {pendingAnswer.optionLabel}<span class="sr-only">{pendingAnswer.itemId}</span></span></div>
	{/if}
	<TaskCard />
	<AskAnswerForm />
</section>
`;

const TC_SVELTE = `<script lang="ts">
	let { task = null, ask = null }: { task?: unknown; ask?: unknown } = $props();
</script>
<article class="task-card">{String(task ?? '')}<span class="ask">{String(ask ?? '')}</span></article>
`;

const AF_SVELTE = `<script lang="ts">
	let {
		question = '',
		options = [],
		confirm = null,
		selected = null,
		disabled = false,
		onSelect = () => {},
		freeText = '',
		onFreeTextChange = () => {},
		focusFreeText = false,
		phase = 'idle',
		onSubmit = () => {},
		onConfirm = () => {},
		onCancelConfirm = () => {}
	} = $props();
</script>
<form data-part="AskAnswerForm"><p>{question}</p></form>
`;

describe('TasksBoard repair bundle merge, base selection, accepted reuse, and bound-field label prefix', () => {
	it('keeps unchanged files from rejected/3 when rejected/4 only returns TasksBoard (no missing-file monolith errors)', () => {
		const plan = makeTasksBoardPlan();
		const r3Map = new Map<string, string>([
			[TB_PATH, TB_DYNAMIC],
			[TC_PATH, TC_SVELTE],
			[AF_PATH, AF_SVELTE]
		]);
		const r4OnlyJson = JSON.stringify({
			files: [{ path: TB_PATH, content: TB_DYNAMIC }]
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
		// Fixed label "Answer:" in front of dynamic pendingAnswer value is allowed.
		expect(mergedIssues.filter((i) => /Bound field "pendingAnswer"/i.test(i))).toEqual([]);
	});

	it('still reports missing catalog files when NO attempt ever delivered them (rejected/0 alone)', () => {
		const plan = makeTasksBoardPlan();
		const r0Json = JSON.stringify({
			files: [{ path: TB_PATH, content: TB_DYNAMIC }]
		});
		const merged = mergeUiBundleFiles(new Map(), r0Json);
		const issues = verifyUi(plan, merged!.mergedJson);
		expect(issues.some((i) => /missing catalog component file TaskCard/i.test(i))).toBe(true);
		expect(issues.some((i) => /missing catalog component file AskAnswerForm/i.test(i))).toBe(true);
	});

	it('reuses accepted AskAnswerForm (exact 13-prop contract match) on attempt 0, but NOT TaskCard (new ask prop)', async () => {
		await withTempDir('accepted-catalog-seed-', async (dir) => {
			const plan = makeTasksBoardPlan();
			const listPath = join(dir, 'v13.txt');
			const buildsDir = join(dir, 'builds');
			const nyDir = join(buildsDir, '100240', 'NeedsYouAnswer');
			const tasksDir = join(buildsDir, '063441', 'Tasks');
			mkdirSync(nyDir, { recursive: true });
			mkdirSync(tasksDir, { recursive: true });
			writeFileSync(listPath, 'Tasks 063441/Tasks 88ad266333\nNeedsYouAnswer 100240/NeedsYouAnswer 6aa29affb9\n');
			writeFileSync(
				join(nyDir, 'run-receipt.json'),
				JSON.stringify({
					status: 'passed',
					actions: [
						{
							action: 'module-tests:invoke',
							request: { part: JSON.stringify({ files: [{ path: AF_PATH, content: AF_SVELTE }] }) }
						}
					]
				})
			);
			writeFileSync(
				join(tasksDir, 'run-receipt.json'),
				JSON.stringify({
					status: 'passed',
					actions: [
						{
							action: 'module-tests:invoke',
							request: {
								part: JSON.stringify({
									files: [{ path: TC_PATH, content: '<script lang="ts">let { task = null } = $props();</script><article>{task}</article>' }]
								})
							}
						}
					]
				})
			);
			const prevList = process.env.HARNESS_ACCEPTED_LIST_PATH;
			const prevBuilds = process.env.HARNESS_ACCEPTED_BUILDS_DIR;
			process.env.HARNESS_ACCEPTED_LIST_PATH = listPath;
			process.env.HARNESS_ACCEPTED_BUILDS_DIR = buildsDir;
			try {
				const seeded = resolveAcceptedCatalogFiles(dir, plan);
				expect(seeded.has(AF_PATH)).toBe(true);
				expect(seeded.get(AF_PATH)?.sourceBuild).toBe('100240/NeedsYouAnswer');
				expect(seeded.has(TC_PATH)).toBe(false);

				const prompt = formatRequiredFilesPrompt(requiredBundlePaths(plan), seeded);
				expect(prompt).toContain(TB_PATH);
				expect(prompt).toContain(TC_PATH);
				expect(prompt).toContain(AF_PATH);
				expect(prompt).toContain('Missing from the catalog');
				expect(prompt).toContain('LOCKED accepted sub-parts');
			} finally {
				if (prevList === undefined) delete process.env.HARNESS_ACCEPTED_LIST_PATH;
				else process.env.HARNESS_ACCEPTED_LIST_PATH = prevList;
				if (prevBuilds === undefined) delete process.env.HARNESS_ACCEPTED_BUILDS_DIR;
				else process.env.HARNESS_ACCEPTED_BUILDS_DIR = prevBuilds;
			}
		});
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
				if (attempt === 2) return { output: makeOut('a2-worse'), issues: ['n1', 'n2', 'n3', 'n4'] };
				return { output: makeOut('a3-clean'), issues: [] };
			},
			2,
			6
		);

		expect(res.issues).toEqual([]);
		expect(bestCodesSeen[3]).toContain('a1-best-tb');
		expect(prompts[3]).toContain('a1-best-tb');
		expect(prompts[3]).toContain('Files currently in the base bundle (kept unchanged if you omit them):');
		expect(prompts[3]).toContain(`- ${TB_PATH}`);
		expect(prompts[3]).toContain(`- ${TC_PATH}`);
		expect(prompts[3]).toContain(`- ${AF_PATH}`);
		expect(prompts[3]).toContain('Return ONLY the files you change');
	});

	it('still rejects static hardcoded text with no dynamic expression on div.tb-toast', () => {
		const plan = makeTasksBoardPlan();
		const staticTb = TB_DYNAMIC.replace(
			'<div class="tb-toast" data-field="pendingAnswer"><span>Answer: {pendingAnswer.optionLabel}<span class="sr-only">{pendingAnswer.itemId}</span></span></div>',
			'<div class="tb-toast" data-field="pendingAnswer"><span>Answer: Approve deploy</span></div>'
		);
		const bundle = JSON.stringify({
			files: [
				{ path: TB_PATH, content: staticTb },
				{ path: TC_PATH, content: TC_SVELTE },
				{ path: AF_PATH, content: AF_SVELTE }
			]
		});
		const issues = verifyUi(plan, bundle);
		expect(issues.some((i) => /Bound field "pendingAnswer".*renders static literal text/i.test(i))).toBe(true);
	});
});
