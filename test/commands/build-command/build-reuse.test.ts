import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { buildInventory } from '../../../src/commands/development-tooling/build-command/buildInventory';
import {
	briefReuse,
	configAliases,
	reuseBriefLimit,
	reuseFilePath,
	reuseLine,
	reuseUnits,
	sharedKit
} from '../../../src/commands/development-tooling/build-command/buildReuse';
import type {
	BuildReuse,
	ReuseUnit
} from '../../../src/commands/development-tooling/build-command/buildReuse.types';
import { listReuse } from '../../../src/commands/development-tooling/build-command/buildTargetSeed';
import { buildTaskInput } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { taskBuildSchema } from '../../../src/commands/development-tooling/build-command/buildTaskSchema';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { taskInputSchema } from '../../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import { withTempRepo } from '../../support/temporary';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';
import { fixtureFile } from './partTesterFixture';
import { realPageTask } from './realPageTask';

const target = 'packages/hub/src/routes/lists/+page.svelte';
/** The Hub's package config, as the part tester fixture keeps it: the same import aliases. */
const hubConfig = readFileSync(fixtureFile('hub/svelte.config.js.txt'), 'utf8');
const read = (path: string) =>
	!path.startsWith('packages/hub/') && existsSync(path) ? readFileSync(path, 'utf8') : undefined;
let units: ReuseUnit[];

/** Made-up components of the target package: no test here reads the real one. */
const ownFolder = 'packages/hub/src/components/shared-primitives';
const own = Array.from({ length: reuseBriefLimit + 3 }, (_, index) => ({
	title: `FixtureChip${index}`,
	source: `${ownFolder}/FixtureChip${index}.svelte`,
	responsibility: 'Shows one made-up chip.'
}));

/** The registry's real shared components beside the made-up ones, as a new page lists them. */
beforeAll(async () => {
	const { components } = await buildInventory('page', 'NoSuchPageForReuse');
	const shared = components.filter(({ source }) => !source.startsWith('packages/hub/'));
	const options = { aliases: configAliases(hubConfig), read };
	units = reuseUnits(target, [...shared, ...own], options);
}, 120_000);

describe('the reusable components a build lists', () => {
	test('reads the package aliases from its config text', () => {
		expect(configAliases(hubConfig)).toEqual({
			$reports: '../reports/src',
			$desktop: '../desktop/src',
			$shared: '../reports/src/components'
		});
	});

	test('names every shared kit component first, by an import that resolves in the Hub', () => {
		const kit = units.filter((unit) => unit.kit);
		expect(kit.map((unit) => unit.name)).toEqual(sharedKit);
		expect(units.slice(0, kit.length)).toEqual(kit);
		const aliases = configAliases(hubConfig);
		for (const unit of kit) {
			const [alias, ...rest] = unit.import.split('/');
			expect(resolve('packages/hub', aliases[alias], ...rest)).toBe(resolve(unit.source));
			expect(existsSync(unit.source)).toBe(true);
		}
		// The specifier Hub code already writes for the kit.
		const pill = kit.find((unit) => unit.name === 'Pill')!;
		expect(pill.import).toBe('$shared/explorer-ui/explorer-kit/Pill.svelte');
		expect(pill.props).toContain('variant');
		expect(pill.purpose.length).toBeGreaterThan(0);
	});

	test('gives a component of the package itself by relative path from each part', () => {
		const local = units.find((unit) => unit.source.startsWith('packages/hub/src/components/'))!;
		expect(local.import).toBe('');
		const from = 'packages/hub/src/components/shared-primitives/DueChip.svelte';
		const line = reuseLine(local, from);
		const specifier = /from '([^']+)'/.exec(line)![1];
		expect(specifier.startsWith('.')).toBe(true);
		expect(resolve(dirname(from), specifier)).toBe(resolve(local.source));
	});

	test('leaves out the build own parts, atoms and what the package cannot import', () => {
		const skip = [units.find((unit) => !unit.kit)!.source];
		const { components } = { components: units.map((unit) => ({ ...unit, title: unit.name })) };
		const again = reuseUnits(target, components, {
			...{ aliases: configAliases(hubConfig), skip },
			read: () => undefined
		});
		expect(again.map((unit) => unit.source)).not.toContain(skip[0]);
		expect(again).toHaveLength(units.length - 1);
		const outside = [{ title: 'Elsewhere', source: 'packages/game/src/components/Hud.svelte' }];
		expect(reuseUnits(target, outside, { aliases: {}, read: () => undefined })).toEqual([]);
	});
});

describe('the reusable components a brief and the committed list hold', () => {
	test('a brief names the kit and a few of the package, the rest stand in the file', () => {
		const named = briefReuse(target, units);
		const local = named.filter((unit) => !unit.kit);
		expect(named.filter((unit) => unit.kit)).toHaveLength(sharedKit.length);
		expect(local.length).toBeLessThanOrEqual(reuseBriefLimit);
		expect(
			local.every((unit) =>
				unit.source.startsWith('packages/hub/src/components/shared-primitives/')
			)
		).toBe(true);
		expect(named.map((unit) => reuseLine(unit, target)).join('\n').length).toBeLessThan(5_000);
		expect(units.length).toBeGreaterThan(named.length);
	});

	test('commits the full list beside the plan and returns what a brief names', async () => {
		await withTempRepo(async ({ root, git }) => {
			const write = (path: string, text: string) => {
				mkdirSync(dirname(join(root, path)), { recursive: true });
				writeFileSync(join(root, path), text);
			};
			write('packages/hub/svelte.config.js', hubConfig);
			const pill = 'packages/reports/src/components/explorer-ui/explorer-kit/Pill.svelte';
			write(
				pill,
				'<script lang="ts">\n\tlet { label }: { label: string } = $props();\n</script>\n'
			);
			git('add', '-A');
			git('commit', '-q', '-m', 'chore: fixture');
			const plan = buildPlanFixture();
			const components = [{ title: 'Pill', source: pill, responsibility: 'A status chip. More.' }];
			const reuse = await listReuse(root, { plan, target, components, skip: [] });
			expect(reuse?.file).toBe(reuseFilePath(plan.folder));
			expect(reuse?.units.map((unit) => unit.name)).toEqual(['Pill']);
			expect(git('show', `HEAD:${reuse!.file}`)).toContain(
				"- Pill: import Pill from '$shared/explorer-ui/explorer-kit/Pill.svelte'; A status chip. Props: { label }"
			);
			expect(git('log', '-1', '--format=%s')).toBe(
				'chore: list the reusable components for HubListsPage'
			);
			expect(await listReuse(root, { plan, target, components: [], skip: [] })).toBeUndefined();
		});
	});
});

const reuse = (): BuildReuse => ({
	file: 'output/build-plans/HubListsPage/run-test/reuse.md',
	units: briefReuse(target, units)
});

describe('a brief that lists reusable components', () => {
	test('the build lists them once, skips its own parts and tells every new part', async () => {
		const plan = buildPlanFixture();
		const receipt = receiptFixture(plan);
		const { ports, added } = fakePorts();
		const asked: { skip: string[]; target: string }[] = [];
		ports.reuse = async (input) => {
			asked.push(input);
			return reuse();
		};
		await runTaskBuild(receipt, plan, ports, async () => {});
		const build = receipt.taskBuild!;
		expect(asked).toHaveLength(1);
		expect(asked[0].skip).toEqual(build.parts.map((part) => part.target));
		expect(taskBuildSchema.parse(build).reuse?.units).toHaveLength(reuse().units.length);
		for (const task of added) {
			const brief = String(task.instructions);
			expect(brief).toContain('Reusable components: where the design shows what one of them draws');
			expect(brief).toContain(
				"- Pill: import Pill from '$shared/explorer-ui/explorer-kit/Pill.svelte';"
			);
			expect(brief).toContain(`Every other component this package can import: ${reuse().file}`);
			expect(brief).toContain('except to import a reusable component listed below');
			expect(brief.length).toBeLessThan(12_000);
		}
	});

	test('an edited part keeps its own rules and is told of no scaffold', () => {
		const plan = buildPlanFixture();
		const build = { ...receiptFixture(plan).taskBuild!, reuse: reuse() };
		const part = { ...build.parts[0], action: 'edit' as const, scaffold: undefined };
		const { instructions } = buildTaskInput(plan, build, part, { module: 'm' });
		expect(instructions).not.toContain('Start from the scaffold');
		expect(instructions).not.toContain('Reusable components');
	});

	test('the real page brief still fits the task queue and names only the list when filed', () => {
		const { plan, build, page, options } = realPageTask();
		const told = { ...build, reuse: { ...reuse(), file: reuseFilePath(plan.folder) } };
		const input = buildTaskInput(plan, told, { ...page, scaffold: 'atomic' }, options);
		expect(taskInputSchema.safeParse(input).error?.issues ?? []).toEqual([]);
		expect(input.instructions).toContain(
			`Reusable components the project already has are listed in ${plan.folder}/reuse.md`
		);
		expect(input.instructions).not.toContain('- Pill: import Pill');
		expect(input.instructions).toContain('Start from the scaffold: ');
		expect(input.instructions.length).toBeLessThan(16_000);
	});
});

describe('a brief of a plan marked against the shared-component list', () => {
	test('a part of a marked plan is told only of the shared components its plan marked for it', () => {
		const plan = buildPlanFixture();
		const build = { ...receiptFixture(plan).taskBuild!, reuse: reuse() };
		const part = (name: string) => build.parts.find((row) => row.name === name)!;
		part('Pill').registry = { mark: 'reuse-existing', component: 'Pill', owner: 'xy6k6y' };
		part('List row').registry = { mark: 'new-shared', component: 'ListRow', owner: plan.name };
		const brief = (name: string) =>
			buildTaskInput(plan, build, part(name), { module: 'm' }).instructions;
		expect(brief('List row')).toContain('It marked Pill for this part');
		expect(brief('Lists table')).toContain('It marked none for this part');
		for (const name of ['List row', 'Lists table', plan.name]) {
			expect(brief(name)).not.toContain('- Card: import Card');
			expect(brief(name)).not.toContain('Reusable components:');
			expect(brief(name)).toContain(`is listed in ${reuse().file}`);
		}
	});
});
