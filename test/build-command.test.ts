import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
const page = 'reports.component.example-page';
const row = 'reports.component.example-row';
const caller = 'reports.component.example-list';

test(
	'plan reads a pinned page component and its callers without changing the checkout',
	() =>
		withTempRepo(async ({ root, git }) => {
			await seedPage(root);
			git('add', 'specification');
			git('commit', '-qm', 'existing screen');
			const source = git('rev-parse', 'HEAD');
			git('rm', '-qr', 'specification/units');
			const folder = join(root, 'specification/features/planned');
			await mkdir(folder, { recursive: true });
			await writeFile(
				join(folder, 'example.md'),
				[
					'---',
					'buildKind: page',
					'buildTarget: ExamplePage',
					'buildTargetUnit: ' + page,
					'sourceRevision: ' + source,
					'---'
				].join('\n')
			);
			git('add', 'specification');
			git('commit', '-qm', 'request');
			const before = git('show-ref');
			const plan = await runHarness(['build', 'page', 'ExamplePage', '--plan'], root);
			expect(plan.stdout).toContain('Will build');
			expect(plan.stdout).toMatch(/Example page\s*\| page part/);
			expect(plan.stdout).toContain('Reused unchanged');
			expect(plan.stdout).not.toMatch(/reports\.component|specification\//);
			const full = JSON.parse(
				(await runHarness(['build', 'page', 'ExamplePage', '--plan', '--json'], root)).stdout
			);
			expect(full.sourceRevision).toBe(source);
			expect(full.modules).toContainEqual(
				expect.objectContaining({
					id: row,
					status: 'existing',
					builder: null,
					callers: [expect.objectContaining({ id: page })]
				})
			);
			const fresh = await runHarness(['build', 'component', 'NewCard', '--plan'], root);
			expect(fresh.stdout).toContain('Create the requested part.');
			expect(git('show-ref')).toEqual(before);
			expect(git('status', '--porcelain')).toBe('');
		}),
	30000
);

async function cardManifest() {
	return JSON.parse(
		await readFile(
			new URL(
				'../specification/units/reports.component.explorer-ui-explorer-kit-card.json',
				import.meta.url
			),
			'utf8'
		)
	);
}

async function seedPage(root: string) {
	const registry = join(root, 'specification/units');
	await mkdir(registry, { recursive: true });
	const template = await cardManifest();
	for (const [id, name, edges] of [
		[page, 'ExamplePage', [row]],
		[row, 'Row', []],
		[caller, 'List', [page]]
	] as const) {
		const manifest = {
			...template,
			id,
			title: name,
			owns: { source: ['src/components/' + name + '.svelte'], symbols: [name] },
			dependencies: edges.map((unit) => ({ unit, via: 'import', origin: 'derived' }))
		};
		await writeFile(join(registry, id + '.json'), JSON.stringify(manifest));
	}
}

test(
	'page plans place sections beneath the page and list nested shared components',
	() =>
		withTempRepo(async ({ root, git }) => {
			await seedPage(root);
			git('add', '.');
			git('commit', '-qm', 'catalog');
			const revision = git('rev-parse', 'HEAD');
			await writeComposition(root, revision);
			git('add', '.');
			git('commit', '-qm', 'page plan');
			const run = (...args: string[]) =>
				runHarness(['build', 'page', 'ExamplePage', '--plan', ...args], root);
			const result = JSON.parse((await run('--json')).stdout);
			expect(result.modules).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						id: 'example.section',
						ownership: 'page-specific',
						plannedParent: 'src/components/example-page'
					}),
					expect.objectContaining({
						id: 'example.chip',
						ownership: 'shared',
						plannedParent: 'src/components/shared-primitives'
					}),
					expect.objectContaining({
						id: row,
						status: 'existing',
						builder: null,
						ownership: 'shared'
					})
				])
			);
			const output = (await run()).stdout;
			const shared = output.split('\nShared components\n')[1].split('\nCost\n')[0];
			expect(
				shared
					.split('\n')
					.filter((line) => line.includes('[View]'))
					.map((line) =>
						line
							.split('|')
							.slice(0, 3)
							.map((cell) => cell.trim())
							.join(' / ')
					)
			).toMatchInlineSnapshot(`
				[
				  "Agent chip / new / Settings section",
				  "Row / existing / reuse / Example page, Agent chip",
				]
			`);
			expect(shared).not.toMatch(/^Settings section\s*\|/m);
		}),
	30000
);

async function writeComposition(root: string, sourceRevision: string) {
	const folder = 'specification/evidence/build-plans/example';
	const spec = join(root, 'specification/features/planned');
	await mkdir(spec, { recursive: true });
	await mkdir(join(root, folder), { recursive: true });
	await writeFile(
		join(root, folder, 'example.png'),
		Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+cL9sAAAAASUVORK5CYII=',
			'base64'
		)
	);
	await writeFile(
		join(spec, 'example.md'),
		[
			'---',
			'buildKind: page',
			'buildTarget: ExamplePage',
			'buildTargetUnit: ' + page,
			'sourceRevision: ' + sourceRevision,
			'---'
		].join('\n')
	);
	const image = 'example.png';
	const parts = {
		[page]: { image, uses: ['example.section'] },
		'example.section': {
			image,
			name: 'Settings section',
			pattern: 'section',
			change: 'Show page settings.',
			uses: ['example.chip']
		},
		'example.chip': {
			image,
			name: 'Agent chip',
			pattern: 'chip',
			change: 'Show the chosen agent.',
			uses: [row]
		},
		[row]: { image, pattern: 'row' }
	};
	await writeFile(
		join(spec, 'example.plan.json'),
		JSON.stringify({ folder, sourceRevision, designRevision: sourceRevision, parts })
	);
}
