import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
	partScaffold,
	scaffoldTestMarker
} from '../../../src/commands/development-tooling/build-command/buildPartScaffold';
import {
	packageAtoms,
	seedTarget
} from '../../../src/commands/development-tooling/build-command/buildTargetSeed';
import { buildTaskInput } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { taskBuildSchema } from '../../../src/commands/development-tooling/build-command/buildTaskSchema';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { BuildTargetInput } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { scaffoldFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partScaffold';
import { pieceFiles } from '../../../src/templates/development-tooling/pieces';
import { createTempDirectory } from '../../support/temporary';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

const atoms = 'packages/reports/src/components/shared-primitives/atoms';
const chip = {
	kind: 'component' as const,
	component: 'DueChip',
	target: 'packages/hub/src/components/shared-primitives/DueChip.svelte',
	test: 'packages/hub/test/components/shared-primitives/due-chip.test.ts'
};
const page = {
	kind: 'page' as const,
	component: 'HubListsPage',
	target: 'packages/hub/src/routes/lists/+page.svelte',
	test: 'packages/hub/test/routes/hub-lists-page.test.ts'
};
const generated = (kind: 'component' | 'view', name: string, level?: 'molecule' | 'organism') =>
	pieceFiles(kind, name, { level }).find((file) => file.path.endsWith('.svelte'))!.contents;
const withoutAtomsLine = (source: string) => source.replace(/<!-- @harness-atoms \S+ -->\n/, '');

let root: string | undefined;
afterEach(async () => {
	if (root) await rm(root, { recursive: true, force: true });
	root = undefined;
});

/** A package whose one component already uses an atom library two folders up. */
async function atomicPackage() {
	root = await createTempDirectory('build-scaffold-');
	const write = (path: string, text: string) => {
		mkdirSync(dirname(join(root!, path)), { recursive: true });
		writeFileSync(join(root!, path), text);
	};
	write(`${atoms}/HtmlButton.svelte`, '<button></button>\n');
	write(
		'packages/hub/src/components/shared-primitives/HubFrame.svelte',
		'<!-- @harness-tier organism -->\n<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->\n<hx-div></hx-div>\n'
	);
	return root;
}

describe('the scaffold a part task starts from', () => {
	test('is the template harness generate writes for the kind, at the part own path', () => {
		const shared = partScaffold(chip, atoms);
		expect(shared.shape).toBe('atomic');
		expect(withoutAtomsLine(shared.target)).toBe(
			withoutAtomsLine(generated('component', 'DueChip', 'molecule'))
		);
		expect(shared.target.split('\n').slice(0, 2)).toEqual([
			'<!-- @harness-tier molecule -->',
			'<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->'
		]);
		expect(shared.target).toContain('<hx-section data-harness-component="due-chip">');
		const section = partScaffold({ ...chip, kind: 'section' }, atoms);
		expect(section.target).toContain('<!-- @harness-tier organism -->');
		const route = partScaffold(page, atoms);
		expect(withoutAtomsLine(route.target)).toBe(
			withoutAtomsLine(generated('view', 'HubListsPage'))
		);
		expect(route.target).toContain('<!-- @harness-tier page -->');
		expect(route.target).toContain(
			'<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->'
		);
	});

	test('is the plain template in a package without an atom library', () => {
		const plain = partScaffold(chip);
		expect(plain.shape).toBe('plain');
		expect(plain.target).not.toContain('@harness-tier');
		expect(plain.target).toContain('<section data-harness-component="due-chip">');
	});

	test('gives a starting test that imports the part and fails until it is written', () => {
		const { test: source } = partScaffold(page, atoms);
		expect(source).toContain("import HubListsPage from '../../src/routes/lists/+page.svelte';");
		expect(source).toContain("import { render } from 'svelte/server';");
		expect(source).toContain(`.toBe('${scaffoldTestMarker}')`);
	});
});

describe('seeding a target before its task', () => {
	const input = (part: typeof chip): BuildTargetInput => ({ ...part, title: part.component });

	test('writes the scaffold with the atom library the package already uses', async () => {
		const repo = await atomicPackage();
		expect(packageAtoms(repo, chip.target)).toBe(atoms);
		const seeded = await seedTarget(repo, input(chip), () => packageAtoms(repo, chip.target));
		expect(seeded).toEqual({ scaffold: 'atomic', paths: [chip.target, chip.test] });
		expect(readFileSync(join(repo, chip.target), 'utf8')).toBe(partScaffold(chip, atoms).target);
		expect(readFileSync(join(repo, chip.test), 'utf8')).toContain(scaffoldTestMarker);
	});

	test('keeps a file that exists: an edited part is never seeded', async () => {
		const repo = await atomicPackage();
		const frame = 'packages/hub/src/components/shared-primitives/HubFrame.svelte';
		const before = readFileSync(join(repo, frame), 'utf8');
		const seeded = await seedTarget(repo, input({ ...chip, target: frame }), () => atoms);
		expect(seeded).toEqual({ paths: [] });
		expect(readFileSync(join(repo, frame), 'utf8')).toBe(before);
		expect(existsSync(join(repo, chip.test))).toBe(false);
	});

	test('writes the plain template where no atom library is in use', async () => {
		root = await createTempDirectory('build-scaffold-');
		expect(packageAtoms(root, chip.target)).toBeUndefined();
		const seeded = await seedTarget(root, input(chip), () => packageAtoms(root!, chip.target));
		expect(seeded.scaffold).toBe('plain');
		expect(readFileSync(join(root, chip.target), 'utf8')).toBe(partScaffold(chip).target);
	});

	test('finds the real atom library of the Hub package', () => {
		expect(packageAtoms(resolve('.'), chip.target)).toBe(atoms);
	});
});

describe('a build that seeds its parts', () => {
	const seeding = () => {
		const fake = fakePorts();
		const seen: BuildTargetInput[] = [];
		fake.ports.registerTargets = async (targets) => {
			seen.push(...targets);
			return targets.map((row) => ({
				...{ module: `hub.${row.title}`, commit: 'c0ffee' },
				scaffold: 'atomic' as const
			}));
		};
		return { ...fake, seen };
	};

	test('asks for every new part scaffold by kind and records it on the part', async () => {
		const plan = buildPlanFixture();
		const receipt = receiptFixture(plan);
		const { ports, seen, added } = seeding();
		await runTaskBuild(receipt, plan, ports, async () => {});
		const build = receipt.taskBuild!;
		expect(seen.map((row) => row.kind)).toEqual(build.parts.map((part) => part.kind));
		expect(seen.map((row) => row.test)).toEqual(build.parts.map((part) => part.test));
		expect(build.parts.every((part) => part.scaffold === 'atomic')).toBe(true);
		expect(taskBuildSchema.parse(build).parts[0].scaffold).toBe('atomic');
		const brief = String(added[0].instructions);
		expect(brief).toContain(`Start from the scaffold: ${build.parts[0].target} already holds`);
		expect(brief).toContain("Keep the scaffold's first two lines");
		expect(brief).toContain('the design crop and the scaffold only');
	});

	test('tells the shared tester which scaffold a part began as', () => {
		const plan = buildPlanFixture();
		const build = receiptFixture(plan).taskBuild!;
		const part = { ...build.parts[0], scaffold: 'atomic' as const };
		const judge = { rows: `${plan.folder}/part-rows.json`, hash: 'h', out: '/out' };
		const rows = { part: part.name, rows: [] };
		const { argv } = buildTaskInput(plan, build, part, { module: 'm', rows, judge }).check;
		expect(argv.slice(argv.indexOf('--scaffold'), argv.indexOf('--scaffold') + 2)).toEqual([
			'--scaffold',
			'atomic'
		]);
		expect(argv.length).toBeLessThanOrEqual(32);
		const unseeded = buildTaskInput(plan, build, build.parts[0], { module: 'm', rows, judge });
		expect(unseeded.check.argv).not.toContain('--scaffold');
	});
});

describe('the tester on a part that dropped its scaffold', () => {
	const kept = partScaffold(chip, atoms).target;

	test('passes a part that keeps the two lines and writes atom calls', () => {
		expect(scaffoldFailures(kept, chip.target, 'atomic')).toEqual([]);
	});

	test('refuses missing first lines and native tags, and names them', () => {
		const native = '<script lang="ts">\n</script>\n\n<a href="#x"><span>Add</span></a>\n';
		const failures = scaffoldFailures(native, chip.target, 'atomic');
		expect(failures.map((failure) => [failure.check, failure.viewport, failure.seen])).toEqual([
			['scaffold', 'source', 'no @harness-tier line'],
			['scaffold', 'source', '2 native tags without the hx- prefix: <a>, <span>']
		]);
		const mixed = kept.replace('<hx-h2>{label}</hx-h2>', '<h2>{label}</h2>');
		expect(scaffoldFailures(mixed, chip.target, 'atomic').map((failure) => failure.seen)).toEqual([
			'1 native tag without the hx- prefix: <h2>'
		]);
	});

	test('judges nothing of the scaffold on a part that was not seeded with atoms', () => {
		expect(scaffoldFailures('<a>Add</a>\n', chip.target, undefined)).toEqual([]);
		expect(scaffoldFailures('<a>Add</a>\n', chip.target, 'plain')).toEqual([]);
	});
});
