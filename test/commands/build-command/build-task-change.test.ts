import { describe, expect, test } from 'vitest';
import { taskInputSchema } from '../../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import { buildTaskInput } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import {
	newTaskBuild,
	runTaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { BuiltPartInput } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import {
	changeBuild,
	changeCoder,
	changePlanFixture,
	changePorts,
	changeReceipt,
	changeTarget,
	pageTest,
	pillTest,
	pillUserTests,
	savedChangePlanFixture
} from './buildChangeFixture';
import { buildPlanFixture } from './buildTaskFixture';

const pillSource = 'packages/hub/src/components/shared-primitives/Pill.svelte';
const pillChange = 'packages/hub/test/components/shared-primitives/pill.change.test.ts';
const pageChange = 'packages/hub/test/routes/hub-lists-page.change.test.ts';
const entry = 'src/commands/development-tooling/build-command/change-check/changeCheckEntry.ts';

async function run(fake: ReturnType<typeof changePorts>, plan = changePlanFixture()) {
	const landed: BuiltPartInput[] = [];
	const land = fake.ports.land;
	fake.ports.land = async (parts) => (landed.push(...parts), land(parts));
	const result = await runTaskBuild(changeReceipt(plan), plan, fake.ports, async () => {});
	const works = fake.calls.filter((call) => call.startsWith('work')).map((c) => c.split(' ')[2]);
	const part = (component: string) =>
		result.taskBuild!.parts.find((row) => row.component === component)!;
	return { result, landed, works, part };
}

const after = (argv: string[], flag: string) => argv[argv.indexOf(flag) + 1];

describe('an edit task of a change build', () => {
	test('is a task the queue accepts, checked by the build with every existing and user test', () => {
		const plan = changePlanFixture();
		const build = changeBuild(plan);
		const pill = build.parts.find((part) => part.component === 'Pill')!;
		const input = taskInputSchema.parse(
			buildTaskInput(plan, build, pill, { module: 'hub.component.pill' })
		);
		expect(input).toMatchObject({ title: 'Edit component Pill', module: 'hub.component.pill' });
		// The worker may write the unit and one new test file; an existing test is outside its scope.
		expect(input.verificationFiles).toEqual([pillChange]);
		const argv = input.check!.argv;
		expect(argv.slice(0, 3)).toEqual(['bun', 'run', entry]);
		expect(after(argv, '--base')).toBe('ba5e');
		expect(after(argv, '--target')).toBe(pillSource);
		expect(after(argv, '--added')).toBe(pillChange);
		expect(after(argv, '--existing')).toBe(pillTest);
		expect(after(argv, '--users')).toBe(pillUserTests.join(','));
		expect(argv).toContain('--shared');
		expect(argv.length).toBeLessThanOrEqual(32);
	});

	test('briefs the worker to edit the file in place and leave every existing test alone', () => {
		const plan = changePlanFixture();
		const build = changeBuild(plan);
		const pill = build.parts.find((part) => part.component === 'Pill')!;
		const brief = buildTaskInput(plan, build, pill, { module: 'hub.component.pill' }).instructions;
		expect(brief).toContain(`Edit this file in place: ${pillSource}`);
		expect(brief).toContain('Keep everything the new design does not change.');
		expect(brief).toContain('A new optional count prop; without it the chip renders as today.');
		for (const file of [pillTest, ...pillUserTests]) expect(brief).toContain(`- ${file}`);
		expect(brief).toContain(`Write only ${pillSource} and ${pillChange}`);
		expect(brief).not.toContain('do not open, copy or adapt other implementation files');
		const page = build.parts.at(-1)!;
		const pageBrief = buildTaskInput(plan, build, page, { module: 'hub.page.lists' }).instructions;
		expect(pageBrief).toContain(`Old design crop: ${plan.folder}/previous/artboard-0.png`);
		expect(pageBrief).toContain(`Write only ${changeTarget} and ${pageChange}`);
	});
});

describe('what a change build tells its workers beyond an edit', () => {
	test('briefs a variant beside its shared unit, and a page test to import the page by its name', () => {
		const variant = {
			part: 'Pill',
			action: 'new',
			variantOf: 'hub.component.pill',
			variant: 'Count pill',
			reason: 'A renamed prop breaks List row.'
		};
		const plan = savedChangePlanFixture([variant]);
		const build = changeBuild(plan);
		const pill = build.parts.find((part) => part.component === 'CountPill')!;
		const brief = buildTaskInput(plan, build, pill, { module: 'hub.component.count' }).instructions;
		expect(brief).toContain('This is a new variant beside the shared unit hub.component.pill');
		expect(brief).toContain('Why a variant: A renamed prop breaks List row.');
		// A later change plan finds a built page through the import line of its route test.
		const fresh = buildPlanFixture();
		const built = newTaskBuild('zv81my49pj', fresh, changeTarget, {
			...changeCoder,
			exists: () => false
		});
		const page = buildTaskInput(fresh, built, built.parts.at(-1)!, { module: 'hub.page.lists' });
		expect(page.instructions).toContain(
			`Write ${pageTest}: import the page with the line import HubListsPage from '../../src/routes/lists/+page.svelte';`
		);
	});
});

describe('a change build', () => {
	test('edits adapted units, builds new ones, gives kept ones no task and lands only plan files', async () => {
		const fake = changePorts({}, (component) => ({
			detail: 'every test passed',
			ran: [{ file: `${component}.test.ts`, group: 'existing' as const, result: 'pass' as const }]
		}));
		const { result, landed, works, part } = await run(fake);
		expect(fake.calls.slice(0, 2)).toEqual(['feature build-zv81my49pj', 'register DueChip']);
		expect(works).toEqual([
			'hub.component.pill',
			'hub.DueChip',
			'hub.component.hub-lists-header',
			'hub.page.lists'
		]);
		expect(fake.calls).toContain(`work build-zv81my49pj hub.component.pill ${pillChange}`);
		expect(result.status).toBe('built');
		expect(landed.find((row) => row.component === 'HubListsPage')!.files).toEqual([
			changeTarget,
			pageChange
		]);
		expect(landed.flatMap((row) => row.files)).not.toContain(pageTest);
		// The receipt names what ran for each edited part, with the result of each file.
		expect(part('Pill').tests).toMatchObject({
			existing: [pillTest],
			users: pillUserTests,
			added: [pillChange],
			results: [{ file: 'Pill.test.ts', group: 'existing', result: 'pass' }]
		});
	});
});

describe('a change build that must stop', () => {
	test('a user test failing after a shared edit stops the build with cause compat and no retry', async () => {
		const failed = (module: string) =>
			module === 'hub.component.pill' ? { checkPassed: false } : {};
		const fake = changePorts(failed, (component) =>
			component === 'Pill'
				? {
						cause: 'compat' as const,
						detail: `${pillUserTests[0]} failed`,
						ran: [{ file: pillUserTests[0], group: 'users' as const, result: 'fail' as const }]
					}
				: undefined
		);
		const { result, works, part } = await run(fake);
		expect(result.status).toBe('build-blocked');
		expect(fake.calls.filter((call) => call.startsWith('retry'))).toEqual([]);
		expect(works).toEqual(['hub.component.pill', 'hub.DueChip']);
		const row = part('Pill').stages.at(-1)!;
		expect(row).toMatchObject({ stage: 'tester', result: 'fail', cause: 'compat' });
		expect(row.detail).toContain(`${pillUserTests[0]} failed`);
		expect(row.detail).toContain('plan a new variant');
	});

	test('a worker turn that ends failed on a broken user is compat too, not a code failure to retry', async () => {
		// A worker that cannot resume ends its turn failed when the declared check fails.
		const error = 'Declared task check failed and the provider did not report a resumable session.';
		const failed = (module: string) =>
			module === 'hub.component.pill' ? { status: 'failed', error, checkPassed: false } : {};
		const fake = changePorts(failed, (component) =>
			component === 'Pill'
				? { cause: 'compat' as const, detail: 'prop "label" was removed or renamed', ran: [] }
				: undefined
		);
		const { result, works, part } = await run(fake);
		expect(result.status).toBe('build-blocked');
		expect(works).toEqual(['hub.component.pill', 'hub.DueChip']);
		expect(part('Pill').stages.map((row) => `${row.stage} ${row.result} ${row.cause}`)).toEqual([
			'contracts pass undefined',
			'code fail code',
			'tester fail compat'
		]);
		expect(part('Pill').stages.at(-1)!.detail).toContain('plan a new variant');
	});

	test('a shared edit whose plan row lists no users is refused before any model is called', async () => {
		const plan = changePlanFixture();
		delete plan.shared[1].users;
		const fake = changePorts();
		const { result, works, part } = await run(fake, plan);
		expect(result.status).toBe('build-blocked');
		expect(works).not.toContain('hub.component.pill');
		expect(part('Pill').stages.at(-1)).toMatchObject({ stage: 'contracts', cause: 'contract' });
		expect(part('Pill').stages.at(-1)!.detail).toContain('lists no users');
	});
});
