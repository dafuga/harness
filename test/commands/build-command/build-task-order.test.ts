import { rmSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { publishedBuildPlan } from '../../../src/commands/development-tooling/build-command/publishedBuildPlan';
import {
	changeBuild,
	changeCoder,
	changePlanFixture,
	changeTarget,
	pageTest,
	pillTest,
	pillUserTests,
	savedChangePlanFixture,
	savedChangePlanRepo
} from './buildChangeFixture';
import { buildPlanFixture } from './buildTaskFixture';
import { remindersPlanFiles } from './hubRemindersFixture';

const target = 'packages/hub/src/routes/lists/+page.svelte';
const coder = { codeModel: 'claude-haiku-5-5', intelligence: 'medium' as const };

/** A coder whose tree holds none of the planned files. */
const absent = { ...coder, exists: () => false };

describe('bottom-up build order', () => {
	test('shared components come first, leaves before their users, then sections, then the page', () => {
		const build = newTaskBuild('zv81my49pj', buildPlanFixture(), target, {
			...coder,
			exists: () => false
		});
		expect(
			(build.parts ?? []).map((part) => `${part.kind} ${part.component} <- ${part.uses}`)
		).toEqual([
			'component Pill <- ',
			'component ListRow <- Pill',
			'section HubListsHeader <- ',
			'section HubListsListsTable <- List row',
			'page HubListsPage <- Header,Lists table'
		]);
	});

	test('each part has its own file, test and task beside the page package', () => {
		const build = newTaskBuild('zv81my49pj', buildPlanFixture(), target, {
			...coder,
			exists: () => false
		});
		const [pill, , header, , page] = build.parts;
		expect(pill).toMatchObject({
			target: 'packages/hub/src/components/shared-primitives/Pill.svelte',
			test: 'packages/hub/test/components/shared-primitives/pill.test.ts',
			task: 'build-zv81my49pj-pill',
			reused: false,
			stages: []
		});
		expect(header).toMatchObject({
			target: 'packages/hub/src/components/planning-collaboration/HubListsHeader.svelte',
			test: 'packages/hub/test/components/planning-collaboration/hub-lists-header.test.ts',
			task: 'build-zv81my49pj-hub-lists-header'
		});
		expect(page).toMatchObject({
			target,
			test: 'packages/hub/test/routes/hub-lists-page.test.ts',
			task: 'build-zv81my49pj-hub-lists-page'
		});
	});

	test('a component file that already exists is reused and gets no task', () => {
		const existing = 'packages/hub/src/components/shared-primitives/Pill.svelte';
		const build = newTaskBuild('zv81my49pj', buildPlanFixture(), target, {
			...coder,
			exists: (path) => path === existing
		});
		expect(build.parts.filter((part) => part.reused).map((part) => part.name)).toEqual(['Pill']);
	});

	test('a plan without its own page entry still ends with the page', () => {
		const plan = buildPlanFixture();
		plan.main = plan.main.slice(1);
		const build = newTaskBuild('zv81my49pj', plan, target, absent);
		expect(build.parts.at(-1)).toMatchObject({ kind: 'page', uses: ['Header', 'Lists table'] });
	});
});

describe('reuse-existing planned parts in run-HrIDzp', () => {
	test('marked reuse-existing components in run-HrIDzp are not skipped as reused when files exist', () => {
		const { plan } = remindersPlanFiles();
		const remindersTarget = 'packages/hub/src/routes/(projects-sessions)/reminders/+page.svelte';
		const build = newTaskBuild('krqtcj', plan, remindersTarget, { ...coder, exists: () => true });
		const marked = ['PageTitleHeading', 'StatusChip', 'SectionHeading'];
		expect(
			build.parts.filter((p) => marked.includes(p.name)).map((p) => [p.name, p.reused])
		).toEqual(marked.map((name) => [name, false]));
	});

	test('direct uses exclude components already composed transitively through another child', () => {
		const { plan } = remindersPlanFiles();
		const remindersTarget = 'packages/hub/src/routes/(projects-sessions)/reminders/+page.svelte';
		const build = newTaskBuild('krqtcj', plan, remindersTarget, absent);
		const personal = build.parts.find((p) => p.name === 'Personal reminders section')!;
		expect(personal.uses).toEqual(['SectionHeading', 'ReminderList']);
	});
});

describe('bottom-up build order of a change plan', () => {
	test('a change plan edits existing units where they are, keeps the rest and overwrites no test', () => {
		const shared = 'packages/hub/src/components/shared-primitives/';
		const parts = changeBuild().parts;
		expect(
			parts.map((part) => `${part.component} ${part.action}${part.reused ? ' no task' : ''}`)
		).toEqual([
			'Pill edit',
			'ListRow keep no task',
			'DueChip new',
			'HubListsHeader edit',
			'HubListsListsTable keep no task',
			'HubListsPage edit'
		]);
		// An adapted unit is found by its registry unit and source, and its new assertions get a new file.
		expect(parts[0]).toMatchObject({
			target: `${shared}Pill.svelte`,
			module: 'hub.component.pill',
			base: 'blob:Pill.svelte',
			test: 'packages/hub/test/components/shared-primitives/pill.change.test.ts',
			tests: { existing: [pillTest], users: pillUserTests }
		});
		expect(parts[2]).toMatchObject({ target: `${shared}DueChip.svelte`, reused: false });
		// The page's check also runs the tests of every part the plan keeps.
		const page = parts.at(-1)!;
		expect(page).toMatchObject({
			target: changeTarget,
			test: 'packages/hub/test/routes/hub-lists-page.change.test.ts'
		});
		expect(page.tests!.existing).toEqual([
			pageTest,
			pillUserTests[0],
			'packages/hub/test/components/planning-collaboration/hub-lists-lists-table.test.ts'
		]);
	});
});

describe('bottom-up build order of a saved change plan', () => {
	test('the rows a saved change plan keeps in one block give the same tasks as rows on its parts', () => {
		// A row for a unit the new design no longer shows names no part: it gets no task.
		const gone = {
			part: 'Old banner',
			group: 'gone',
			action: 'replace',
			unit: 'hub.component.old'
		};
		const tasks = (plan = changePlanFixture()) =>
			changeBuild(plan).parts.map((part) => ({ ...part, previousImage: undefined }));
		expect(tasks(savedChangePlanFixture([gone]))).toEqual(tasks());
	});

	test('a variant row is built new under its variant name, beside the unit it leaves alone', () => {
		const shared = 'packages/hub/src/components/shared-primitives/';
		const variant = {
			part: 'Pill',
			group: 'shared',
			action: 'new',
			unit: null,
			source: null,
			tests: [],
			reason: 'A renamed prop breaks List row.',
			variantOf: 'hub.component.pill',
			variant: 'Count pill'
		};
		const build = newTaskBuild('zv81my49pj', savedChangePlanFixture([variant]), changeTarget, {
			...changeCoder,
			exists: (path) => changeCoder.exists(path) && !path.endsWith('CountPill.svelte')
		});
		const pill = build.parts.find((part) => part.name === 'Pill')!;
		expect(pill).toMatchObject({
			action: 'new',
			component: 'CountPill',
			target: `${shared}CountPill.svelte`,
			test: 'packages/hub/test/components/shared-primitives/count-pill.test.ts',
			variantOf: 'hub.component.pill',
			reused: false
		});
		expect(pill.refusal).toBeUndefined();
		expect(pill.tests).toBeUndefined();
	});
});

describe('a saved change plan read from its committed run', () => {
	test('the plan reader keeps the rows of the newest committed run', async () => {
		const root = await savedChangePlanRepo();
		const plan = (await publishedBuildPlan(root, 'HubListsPage'))!;
		rmSync(root, { recursive: true, force: true });
		// Every reader of the plan sees the decisions on its parts: the lookup of base blobs too.
		const pill = plan.shared.find((part) => part.name === 'Pill');
		expect(pill).toMatchObject({
			decision: 'adapt',
			source: expect.stringMatching(/Pill\.svelte$/)
		});
		const parts = changeBuild(plan).parts;
		expect(parts.map((part) => `${part.component} ${part.action}`)).toContain('Pill edit');
		expect(parts.filter((part) => part.reused).map((part) => part.component)).toEqual([
			'ListRow',
			'HubListsListsTable'
		]);
	});
});
