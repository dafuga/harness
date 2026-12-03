import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import type {
	ChangePlan,
	ChangeRow
} from '../../src/commands/development-tooling/build-command/planChange.types';
import { changeText, pageSource } from './build-plan-change-fixture';
import { runHarness } from './cli';

const page = 'page.example',
	button = 'component.action-button';
const args = ['plan', 'page', 'ExamplePage', '--json'];
const byPart = (plan: ChangePlan) => Object.fromEntries(plan.rows.map((r) => [r.part, r]));
const unitFields = (name: string, source: string) => ({
	unit: 'component.' + name,
	source,
	contract: 'specification/units/component.' + name + '.json'
});

/** Every part of an existing page gets one decision, read from the registry and the old and new design. */
export async function checkChangeDecisions(
	root: string,
	env: Record<string, string>,
	previous: string
) {
	const result = JSON.parse((await runHarness(args, root, true, env)).stdout);
	const plan: ChangePlan = result.change;
	expect(plan.basis).toEqual({ operation: 'change', target: page, previous, change: changeText });
	// Only the second panel's text differs between the two designs.
	expect(plan.regions).toHaveLength(1);
	const rows = byPart(plan);
	// The page is a route file; its route test names it, and that test is the page's existing test.
	expect(rows.ExamplePage).toMatchObject({
		group: 'page',
		action: 'adapt',
		unit: page,
		source: pageSource,
		contract: 'specification/units/page.example.json',
		tests: ['test/routes/example-page.test.ts']
	});

	// A part whose crop holds no changed region keeps its unit; one whose crop changed is edited.
	const kept = unitFields('first-panel', 'src/routes/example/FirstPanel.svelte');
	expect(rows['First panel']).toMatchObject({ action: 'keep', changed: false, ...kept });
	expect(rows['Message actions']).toMatchObject({ action: 'keep', changed: false });
	const edited = unitFields('second-panel', 'src/routes/example/SecondPanel.svelte');
	expect(rows['Second panel']).toMatchObject({ action: 'adapt', changed: true, ...edited });
	expect(rows['Second panel'].users).toBeUndefined();
	// No unit fits these parts, so they are built new.
	for (const part of ['Draft field', 'Note list', 'Unread count'])
		expect(rows[part]).toMatchObject({ action: 'new', unit: null, source: null, contract: null });
	// A unit that does another job than the part, and a unit no part of the new design uses.
	expect(rows['Drafts heading']).toMatchObject({
		action: 'replace',
		unit: 'component.draft-summary',
		reason: 'The unit counts drafts; the part is a plain heading.'
	});
	expect(rows['Old banner']).toMatchObject({
		group: 'gone',
		action: 'replace',
		image: null,
		...unitFields('old-banner', 'src/routes/example/OldBanner.svelte')
	});
	// A shared unit found by its name, drawn where nothing changed.
	// A library unit only this page uses is not shared: no other user could break.
	const title = { action: 'keep', unit: 'component.page-title', shared: false };
	expect(rows['Page title']).toMatchObject(title);
	checkSharedAdapt(rows['Send button']);
	expect(plan.rows.every((r) => r.reason.length > 0 && !r.reason.includes('\n'))).toBe(true);
	await checkSavedPlan(join(root, result.imageFolder));
	await checkRefusals(plan);
	return plan;
}
/** The plan folder shows the decisions as tables and counts them in its check record. */
async function checkSavedPlan(folder: string) {
	const table = await readFile(join(folder, 'plan.txt'), 'utf8');
	expect(table).toMatch(/Changes\n[^\n]*Decision[\s\S]*\| Second panel \| adapt \|/);
	expect(table).toMatch(
		/Shared unit changes[\s\S]*OtherPage \(test\/routes\/other-page\.test\.ts\)/
	);
	const saved = JSON.parse(await readFile(join(folder, 'check.json'), 'utf8'));
	expect(saved.change).toEqual({ keep: 3, adapt: 3, new: 20, replace: 2, sharedAdapt: 1 });
}
/** A shared unit whose library sheet changed is adapted only in an additive way, with every user listed. */
function checkSharedAdapt(row: ChangeRow) {
	expect(row).toMatchObject({
		group: 'shared',
		action: 'adapt',
		shared: true,
		...unitFields('action-button', 'src/components/ActionButton.svelte')
	});
	// Users are listed in unit id order, each with the tests that must still pass.
	expect(row.users).toEqual([
		{
			unit: 'component.other-page',
			source: 'src/routes/OtherPage.svelte',
			tests: ['test/routes/other-page.test.ts']
		},
		{ unit: page, source: pageSource, tests: ['test/routes/example-page.test.ts'] }
	]);
	expect(row.compatibility).toMatchObject({
		form: 'optional-prop',
		statement: 'Add an optional count; without it the button looks as today.'
	});
	expect(row.compatibility?.after.inputs.map((i) => i.name)).toEqual(['label', 'tone', 'count']);
	expect(row.compatibility?.before.inputs.map((i) => i.name)).toEqual(['label', 'tone']);
}
/** The plan check is a script: it refuses a finished plan that breaks a rule, whoever wrote the rows. */
async function checkRefusals(plan: ChangePlan) {
	const { checkChangePlan } =
		await import('../../src/commands/development-tooling/build-command/checkChangePlan');
	const edit = (part: string, change: (row: ChangeRow) => void) => {
		const copy: ChangePlan = JSON.parse(JSON.stringify(plan));
		change(copy.rows.find((r) => r.part === part)!);
		return () => checkChangePlan(copy);
	};
	expect(checkChangePlan(plan).sharedAdapt).toBe(1);
	expect(edit('Second panel', (r) => (r.action = 'keep'))).toThrow(
		'A keep row sits on a changed region: Second panel'
	);
	expect(edit('Send button', (r) => delete r.users)).toThrow('lacks its user list: Send button');
	expect(edit('Send button', (r) => (r.compatibility!.statement = ' '))).toThrow(
		'lacks its compatibility statement: Send button'
	);
	const inputs = (r: ChangeRow) => r.compatibility!.after.inputs;
	expect(edit('Send button', (r) => (inputs(r)[0].name = 'text'))).toThrow(
		'Send button removes or renames input label'
	);
	expect(edit('Send button', (r) => (inputs(r)[1].default = 'strong'))).toThrow(
		'Send button changes the default of input tone'
	);
	expect(edit('Send button', (r) => (inputs(r)[2].required = true))).toThrow(
		'Send button adds a required input count'
	);
}
/** A change that renames a shared unit's prop is refused; the next answer plans a variant and leaves the unit alone. */
export async function checkVariantInsteadOfRename(root: string, env: Record<string, string>) {
	const flag = join(root, 'fixture-bin', 'rename-prop');
	await writeFile(flag, '1');
	const result = JSON.parse((await runHarness(args, root, true, env)).stdout);
	await rm(flag);
	const refused = JSON.parse(
		await readFile(join(root, result.imageFolder, 'step-fit-1.json'), 'utf8')
	);
	expect(refused.validation).toContain('Send button removes or renames input label');
	expect(refused.validation).toContain('plan a variant');
	const row = byPart(result.change)['Send button'];
	expect(row).toMatchObject({
		action: 'new',
		unit: null,
		variantOf: button,
		variant: 'Count button',
		reason: 'A count needs another label.'
	});
	expect(row.users).toBeUndefined();
	expect(result.change.rows.some((r: ChangeRow) => r.unit === button)).toBe(false);
	expect(result.generation.steps.filter((s: { stage: string }) => s.stage === 'fit')).toHaveLength(
		2
	);
}
