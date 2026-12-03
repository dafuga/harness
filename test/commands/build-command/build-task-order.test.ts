import { describe, expect, test } from 'vitest';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { buildPlanFixture } from './buildTaskFixture';

const target = 'packages/hub/src/routes/lists/+page.svelte';
const coder = { codeModel: 'claude-haiku-5-5', intelligence: 'medium' as const };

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
});

describe('bottom-up build order without a page entry', () => {
	test('a plan without its own page entry still ends with the page', () => {
		const plan = buildPlanFixture();
		plan.main = plan.main.slice(1);
		const build = newTaskBuild('zv81my49pj', plan, target, {
			...coder,
			exists: () => false
		});
		expect(build.parts.at(-1)).toMatchObject({ kind: 'page', uses: ['Header', 'Lists table'] });
	});
});
