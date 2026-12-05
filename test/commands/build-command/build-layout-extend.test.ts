import { describe, expect, test } from 'vitest';
import { judgedPlan } from '../../../src/commands/development-tooling/build-command/buildLayoutPlan';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { ExistingVerdict } from '../../../src/commands/development-tooling/build-command/buildLayout.types';
import type { BuildPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { builtBefore, layoutFiles, layoutPlanFixture } from './buildLayoutFixture';
import { fakePorts, receiptFixture } from './buildTaskFixture';

const header = `${layoutFiles}/PageHeader.svelte`;
const bar = `${layoutFiles}/HubTabBar.svelte`;
const tests = 'packages/hub/test/components/shared-primitives';
const ownTest = `${tests}/page-header.test.ts`;
const pageTest = `${tests}/page-header.hub-lists-page.test.ts`;
const task = 'build-zv81my49pj-page-header';
const cliTest = 'test/commands/build-command/part-page-header.e2e.test.ts';

/**
 * What the shared tester measures on the header an earlier page built, rendered for the Lists
 * page: it has only that page's example, so it shows "Scheduled tasks" at that page's size.
 */
const differs =
	'e36 [example] expected: text "Lists" visible to a person; seen: not in the page | e35 [style] expected: padding 18px 24px 18px 24px, 678x73px, as the design draws this part (e35); seen: padding 22px 24px 18px 24px, 678x88px';
const matches: ExistingVerdict = { passed: true, detail: '3 rows seen' };

/** The header as the extension landed it: the first page's default, and the Lists page's entry. */
const extended = [
	'<script module lang="ts">',
	"\texport const example = { title: 'Scheduled tasks' };",
	"\texport const examples = { HubListsPage: { title: 'Lists', variant: 'page' } };",
	'</script>',
	'<script lang="ts">',
	"\tlet { title, variant = 'panel' }: { title: string; variant?: string } = $props();",
	'</script>',
	'<h2 data-variant={variant}>{title}</h2>'
].join('\n');
const sources: Record<string, string> = { [header]: extended };

/** A build of the Lists plan, whose tab bar and page header an earlier page's build left. */
async function built(judgeExisting: (part: BuildPart) => ExistingVerdict) {
	const plan = layoutPlanFixture();
	const fake = fakePorts();
	const judged: string[] = [];
	const fixed = { rows: 'plan/part-rows.json', hash: 'ab12', out: '/tested' };
	const names = judgedPlan(plan)
		.shared.concat(plan.main)
		.map((part) => part.name);
	const rows = { parts: names.map((part) => ({ part, rows: [] })), page: [] };
	const ports = {
		...fake.ports,
		judge: async () => fixed,
		verdict: async () => '3 rows seen',
		source: async (path: string) =>
			path === fixed.rows ? JSON.stringify(rows) : (sources[path] ?? '<p>part</p>'),
		judgeExisting: async (_: unknown, part: BuildPart) => (
			judged.push(part.target),
			judgeExisting(part)
		),
		// The tests that name a file, as the tree has them: the unit's own, and one of the CLI's.
		testsOf: async (source: string) => (source === header ? [ownTest, cliTest, pageTest] : [])
	};
	const receipt = receiptFixture(plan, { exists: builtBefore });
	const result = await runTaskBuild(receipt, plan, ports, async () => undefined);
	const part = (name: string) => result.taskBuild!.parts.find((row) => row.name === name)!;
	const queued = (id: string) =>
		fake.added.find((row) => row.id === id) as
			| {
					title: string;
					instructions: string;
					verificationFiles: string[];
					check: { argv: string[] };
			  }
			| undefined;
	return { result, part, calls: fake.calls, judged, added: queued(task), queued };
}

const headerDiffers = (part: BuildPart): ExistingVerdict =>
	part.target === header ? { passed: false, detail: differs } : matches;
const after = (argv: string[], flag: string) => argv[argv.indexOf(flag) + 1];

describe('an existing shared layout part that differs from the page that reuses it', () => {
	test('is extended for this page by one additive edit task, and judged again', async () => {
		const { result, part, calls, judged } = await built(headerDiffers);
		// Both were judged as they are first, by script; only the one that differs is worked.
		expect(judged).toEqual([bar, header]);
		expect(calls).toContain('register PageHeader');
		expect(
			calls.filter((call) => call.startsWith('work') && /PageHeader|TabBar/.test(call))
		).toEqual([`work build-zv81my49pj hub.PageHeader ${pageTest}`]);
		expect(calls.filter((call) => call.startsWith('retry'))).toEqual([]);
		expect(calls.filter((call) => call.startsWith('land')).join(' ')).toContain('PageHeader');
		expect(part('Page header')).toMatchObject({
			...{ action: 'edit', extended: 'HubListsPage', module: 'hub.PageHeader', test: pageTest },
			// Read-only: the unit's tests in its own package, less the file this page adds.
			tests: { existing: [ownTest], users: [], added: [pageTest] },
			stages: [
				{ stage: 'tester', result: 'fail', cause: 'differs', costUsd: 0 },
				{ stage: 'contracts', result: 'pass' },
				{ stage: 'code', result: 'pass' },
				{ stage: 'tester', result: 'pass' }
			]
		});
		expect(part('Page header').existing).toBeUndefined();
		// The one that matches is used as it is: no task, no worker.
		expect(part('Phone tab bar')).toMatchObject({ existing: {}, stages: [{ result: 'pass' }] });
		expect(part('Phone tab bar').stages).toHaveLength(1);
		expect(result.status).toBe('built');
	});

	test('one the tester could not judge is not extended: nothing says it differs', async () => {
		const { result, part, calls } = await built((row) => {
			if (row.target === header) throw new Error('browserType.launch: no Chromium');
			return matches;
		});
		expect(part('Page header').stages).toMatchObject([
			{ stage: 'tester', result: 'fail', cause: 'spawn', costUsd: 0 }
		]);
		expect(part('Page header').existing).toBeDefined();
		expect(calls.join(' ')).not.toContain('PageHeader');
		expect(result.status).toBe('build-blocked');
	});
});

describe('the task that extends a shared layout part for one more page', () => {
	test("the worker is told to add this page's example and keep every earlier page's", async () => {
		const { added } = await built(headerDiffers);
		expect(added).toMatchObject({ title: 'Edit layout PageHeader', verificationFiles: [pageTest] });
		const brief = added!.instructions;
		expect(brief).toContain(
			`Extend the existing shared layout PageHeader ("Page header") so it also draws the approved HubListsPage design.\nEdit this file in place: ${header}.`
		);
		expect(brief).toContain('examples.HubListsPage');
		expect(brief).toContain(
			'Leave `export const example` and every other entry of `examples` exactly as they are'
		);
		// Size, padding, border and corners of this page are a variant behind an optional prop.
		expect(brief).toMatch(/size, padding, border, corners.*optional.*prop/s);
		expect(brief).toContain(differs);
		expect(brief).toContain(`- ${ownTest}`);
		// A new part's rule would have it overwrite the one example every earlier page is judged with.
		expect(brief).not.toContain('export the props that reproduce the design crop from');
	});

	test("its check keeps the earlier examples, then judges this page's rows", async () => {
		const { added } = await built(headerDiffers);
		const argv = added!.check.argv;
		expect(argv).toContain('--shared');
		expect(after(argv, '--page')).toBe('HubListsPage');
		expect(after(argv, '--target')).toBe(header);
		expect(after(argv, '--existing')).toBe(ownTest);
		expect(after(argv, '--added')).toBe(pageTest);
		const then = JSON.parse(after(argv, '--then')) as string[];
		expect(after(then, '--part')).toBe('Page header');
		expect(after(then, '--target')).toBe(header);
		expect(after(then, '--test')).toBe(pageTest);
		expect(after(then, '--rows')).toBe('plan/part-rows.json');
	});

	test('the page that composes it is told to pass the props of its own example', async () => {
		const { queued } = await built(headerDiffers);
		const brief = queued('build-zv81my49pj-hub-lists-page')!.instructions;
		expect(brief).toContain(`- PageHeader: ${header}\n  Props: its script as built:`);
		expect(brief).toContain(
			'\n  On this page pass it the props of examples.HubListsPage in that file: its content and variant here.'
		);
		// A part without an example of this page is passed its props as before.
		expect(brief.match(/pass it the props of examples\./g)).toHaveLength(1);
	});
});
