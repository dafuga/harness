import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRunPrompts';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = process.cwd();
const COS_DIR = join(ROOT, 'output/ember/opus/builds/061053/ChiefOfStaffWidget');
const COS_REL = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';

describe('Hydrogen multi-fault static collection and progress-aware repair loop', () => {
	it('collects ALL script, date, focus, template, and CSS faults at once on all 3 rejected rounds of 061053/ChiefOfStaffWidget', () => {
		const wiringPath = join(COS_DIR, 'ui-wiring.json');
		if (!existsSync(wiringPath)) return;
		const plan = { ...JSON.parse(readFileSync(wiringPath, 'utf8')), issues: [] };

		// Round 0: had document + toLocaleDateString + toLocaleTimeString + template/CSS faults.
		// Previously stopped at "document" only (1 issue); now reports all 11 at once with exact helpers.
		const r0 = readFileSync(join(COS_DIR, 'rejected/0', COS_REL), 'utf8');
		const issues0 = verifyUi(plan, JSON.stringify({ files: [{ path: COS_REL, content: r0 }] }));
		expect(issues0.length).toBeGreaterThanOrEqual(10);
		expect(issues0.some((i) => /forbidden.*"document"/.test(i) && /onkeydown on role="dialog"/.test(i))).toBe(true);
		expect(issues0.some((i) => /\.toLocaleDateString\(\)/.test(i) && /\$reports\/helpers\/strings\/formatTime/.test(i))).toBe(true);
		expect(issues0.some((i) => /\.toLocaleTimeString\(\)/.test(i) && /\$reports\/helpers\/strings\/formatTime/.test(i))).toBe(true);
		expect(issues0.some((i) => /messages\.length/.test(i))).toBe(true);
		expect(issues0.some((i) => /width: 100%/.test(i))).toBe(true);
		expect(issues0.some((i) => /Unwired field session/.test(i))).toBe(true);

		// Round 1: had both toLocaleDateString and toLocaleTimeString + template/CSS faults (10 total).
		const r1 = readFileSync(join(COS_DIR, 'rejected/1', COS_REL), 'utf8');
		const issues1 = verifyUi(plan, JSON.stringify({ files: [{ path: COS_REL, content: r1 }] }));
		expect(issues1.length).toBeGreaterThanOrEqual(9);
		expect(issues1.some((i) => /\.toLocaleDateString\(\)/.test(i))).toBe(true);
		expect(issues1.some((i) => /\.toLocaleTimeString\(\)/.test(i))).toBe(true);
		expect(issues1.some((i) => /width: 100%/.test(i))).toBe(true);

		// Round 2: had const MONTHS + template/CSS faults (9 total).
		const r2 = readFileSync(join(COS_DIR, 'rejected/2', COS_REL), 'utf8');
		const issues2 = verifyUi(plan, JSON.stringify({ files: [{ path: COS_REL, content: r2 }] }));
		expect(issues2.length).toBeGreaterThanOrEqual(8);
		expect(issues2.some((i) => /unsupported variable declaration/.test(i) && /MONTHS/.test(i) && /\$reports\/helpers\/strings\/formatTime/.test(i))).toBe(true);
		expect(issues2.some((i) => /width: 100%/.test(i))).toBe(true);
	});

	it('allows up to 6 attempts when each attempt fixes every prior fault, and records every attempt', async () => {
		const promptsSeen: string[] = [];
		const sequence = [
			['Line 10: fault A', 'Line 20: fault A2'],
			['Line 12: fault B'],
			['Line 14: fault C'],
			['Line 16: fault D'],
			['Line 18: fault E'],
			[]
		];
		const res = await repairUiCode(
			'base prompt',
			async (prompt, attempt) => {
				promptsSeen.push(prompt);
				return {
					output: { 'ui-part-code': `code-attempt-${attempt}` },
					issues: sequence[attempt] ?? []
				};
			},
			2
		);
		expect(res.issues).toEqual([]);
		expect(res.repairAttempts).toHaveLength(6);
		expect(res.repairAttempts.map((r) => [r.attempt, r.status])).toEqual([
			[0, 'failed'],
			[1, 'failed'],
			[2, 'failed'],
			[3, 'failed'],
			[4, 'failed'],
			[5, 'passed']
		]);
		// First repair prompt carries ALL faults from attempt 0
		expect(promptsSeen[1]).toContain('Line 10: fault A');
		expect(promptsSeen[1]).toContain('Line 20: fault A2');
		// Later repair prompts carry previously fixed rules as "ALREADY FIXED"
		expect(promptsSeen[4]).toContain('ALREADY FIXED');
		expect(promptsSeen[4]).toContain('Line 10: fault A');
	});

	it('stops immediately after base repairs when the same fault repeats (even on a shifted line) and caps progress at 6 attempts', async () => {
		// Case 1: repeated fault on attempt 3 (same normalized text, different line number) -> stops at 4 attempts total
		const repeatSeq = [
			['Line 10: fault A'],
			['Line 12: fault B'],
			['Line 14: fault C'],
			['Line 19: fault C'],
			['Line 21: fault D']
		];
		const repeated = await repairUiCode(
			'base',
			async (_prompt, attempt) => ({
				output: { 'ui-part-code': `repeat-${attempt}` },
				issues: repeatSeq[attempt] ?? []
			}),
			2
		);
		expect(repeated.repairAttempts).toHaveLength(4);
		expect(repeated.issues).toEqual(['Line 19: fault C']);

		// Case 2: endless new faults -> caps strictly at 6 total attempts
		const capped = await repairUiCode(
			'base',
			async (_prompt, attempt) => ({
				output: { 'ui-part-code': `cap-${attempt}` },
				issues: [`Line ${10 + attempt}: brand-new-fault-${attempt}`]
			}),
			2
		);
		expect(capped.repairAttempts).toHaveLength(6);
		expect(capped.repairAttempts.every((r) => r.status === 'failed')).toBe(true);
	});

	it('061915/Tasks regression: reports all round 0 & 1 faults across both files at once, accepts round 2 transitive $derived, and still refuses unwired $derived', () => {
		const tasksDir = join(ROOT, 'output/ember/opus/builds/061915/Tasks');
		const wiringPath = join(tasksDir, 'ui-wiring.json');
		if (!existsSync(wiringPath)) return;
		const plan = { ...JSON.parse(readFileSync(wiringPath, 'utf8')), issues: [] };
		const reused = new Set(['packages/reports/src/built/components/PageHeading.svelte']);
		const cardPath = 'packages/reports/src/built/components/TaskCard.svelte';
		const pagePath = 'packages/reports/src/built/pages/HubTasksPage.svelte';
		const loadRound = (r: number) =>
			JSON.stringify({
				files: [
					{ path: cardPath, content: readFileSync(join(tasksDir, `rejected/${r}`, cardPath), 'utf8') },
					{ path: pagePath, content: readFileSync(join(tasksDir, `rejected/${r}`, pagePath), 'utf8') }
				]
			});

		// Round 0: all 3 real faults reported in one pass (TaskCard const STATUS_MAP + HubTasksPage $state + inner scroll box)
		const r0 = verifyUi(plan, loadRound(0), undefined, undefined, reused);
		expect(r0).toHaveLength(3);
		expect(r0.some((i) => /STATUS_MAP/.test(i) && /\{#if\}\/\{:else if\}/.test(i))).toBe(true);
		expect(r0.some((i) => /\$state\(\) initializer for "activeFilter"/.test(i))).toBe(true);
		expect(r0.some((i) => /max-height with overflow-y/.test(i))).toBe(true);

		// Round 1: all 4 real faults reported in one pass (TaskCard Map/.get/NewExpression + HubTasksPage inner scroll box)
		const r1 = verifyUi(plan, loadRound(1), undefined, undefined, reused);
		expect(r1).toHaveLength(4);
		expect(r1.some((i) => /Undeclared identifier Map/.test(i))).toBe(true);
		expect(r1.some((i) => /NewExpression/.test(i))).toBe(true);
		expect(r1.some((i) => /max-height with overflow-y/.test(i))).toBe(true);

		// Round 2: transitive $derived (filteredTasks -> allTasks -> tasks; currentFilter -> initialStatus) passes cleanly
		const r2 = verifyUi(plan, loadRound(2), undefined, undefined, reused);
		expect(r2).toEqual([]);

		// Strictness: breaking the $derived link so allTasks no longer reads tasks MUST still fail
		const brokenPage = readFileSync(join(tasksDir, 'rejected/2', pagePath), 'utf8').replace(
			'const allTasks = $derived(Array.isArray(tasks) ? tasks : []);',
			'const allTasks = $derived([] as typeof tasks);'
		);
		const brokenBundle = JSON.stringify({
			files: [
				{ path: cardPath, content: readFileSync(join(tasksDir, 'rejected/2', cardPath), 'utf8') },
				{ path: pagePath, content: brokenPage }
			]
		});
		const rBroken = verifyUi(plan, brokenBundle, undefined, undefined, reused);
		expect(rBroken.some((i) => /Unwired field tasks/.test(i))).toBe(true);
		expect(rBroken.some((i) => /Missing field tasks/.test(i))).toBe(true);
	});

	it('includes unbulleted list reset, control-only 44px touch targets (height-only for text links), and spaced inline separators in buildInstructions for all pages', () => {
		const nonInteractivePlan = {
			version: 1 as const,
			target: 'ProjectPageDetail',
			kind: 'page' as const,
			inventory: [],
			bindings: [
				{
					kind: 'field' as const,
					label: 'title',
					selector: 'h1',
					component: 'src/pages/ProjectPageDetail.svelte',
					prop: 'part',
					factory: 'ReadProjectPart',
					step: 'read',
					port: 'out',
					module: 'src/pages/ProjectPageDetail.svelte',
					moduleSha256: null,
					definitionSha256: null
				}
			],
			components: [
				{
					component: 'src/pages/ProjectPageDetail.svelte',
					actions: [],
					fields: ['part -> ReadProjectPart.read'],
					missingFactories: []
				}
			],
			states: [{ name: 'populated', when: 'Loaded', shows: 'Page detail' }],
			issues: []
		};
		const prompt = buildInstructions(nonInteractivePlan, false);
		expect(prompt).toContain('list-style: none; margin: 0; padding: 0;');
		expect(prompt).toContain('ONLY to real interactive controls (<a>, <button>, <input>)');
		expect(prompt).toContain('set ONLY `min-height: 44px` (height, NOT `min-width: 44px`)');
		expect(prompt).toContain('status labels, pills, badges and chips keep their normal compact height');
		expect(prompt).toContain('following dash or dot separator in one text run with a space on both sides');

		// Interactive prompt must not contradict the text-link height-only rule
		const interactivePlan = {
			...nonInteractivePlan,
			target: 'NeedsYouAnswer',
			bindings: [
				...nonInteractivePlan.bindings,
				{
					kind: 'action' as const,
					label: 'Select',
					selector: 'button#opt',
					component: 'src/pages/ProjectPageDetail.svelte',
					prop: 'selectOpt',
					factory: 'ui-local',
					step: 'local',
					port: 'in',
					module: 'src/pages/ProjectPageDetail.svelte',
					moduleSha256: null,
					definitionSha256: null
				}
			]
		};
		const interactivePrompt = buildInstructions(interactivePlan, false);
		expect(interactivePrompt).toContain('height only, NOT `min-width: 44px`');
		expect(interactivePrompt).not.toContain('MUST have min-width: 44px; min-height: 44px');
	});
});
