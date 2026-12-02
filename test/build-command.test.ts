import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import {
	artboard,
	page,
	row,
	caller,
	seedPage,
	writeComposition
} from './support/build-plan-fixture';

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
			expect(plan.stdout).toContain('A visual plan needs a target artboard');
			expect(plan.stdout.split('Non-visual modules')[0]).not.toContain('|');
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
			expect(fresh.stdout).toContain('New card. A visual plan needs a target artboard');
			expect(git('show-ref')).toEqual(before);
			expect(git('status', '--porcelain')).toBe('');
		}),
	30000
);

test(
	'page plans place sections beneath the page and list nested shared components',
	() =>
		withTempRepo(async ({ root, git }) => {
			await seedPage(root);
			await mkdir(join(root, 'designs/example'), { recursive: true });
			await writeFile(join(root, artboard), '<main>Page</main>');
			git('add', '.');
			git('commit', '-qm', 'catalog');
			const revision = git('rev-parse', 'HEAD');
			await writeComposition(root, revision, git);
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
			expect(
				result.modules.find((part: { id: string }) => part.id === caller)?.image
			).toBeUndefined();
			const output = (await run()).stdout;
			assertReviewTables(output);
			await verifyCropRejections(root, git);
		}),
	30000
);

function assertReviewTables(output: string) {
	const [visual, nonVisual] = output.split('\nNon-visual modules\n');
	expect(visual).not.toContain('Example data');
	expect(nonVisual).toMatch(/Example data\s*\|.*\| Row\s*\| reuse/);
	expect(nonVisual).not.toContain('Image');
	const shared = visual.split('\nShared components\n')[1];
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
				  "Row / existing / reuse / Agent chip",
				]
			`);
	expect(shared).not.toMatch(/^Settings section\s*\|/m);
}

async function verifyCropRejections(root: string, git: (...args: string[]) => string) {
	const input = join(root, 'specification/features/planned/example.md');
	const original = await readFile(input, 'utf8');
	await writeFile(
		input,
		original.replace('buildKind: page', 'buildKind: page\nbuildUnits: ["another.page"]')
	);
	git('commit', '-qam', 'off-page change');
	const offPage = await runHarness(['build', 'page', 'ExamplePage', '--plan'], root, false);
	expect(offPage.stderr).toContain('Missing target-page crop for proposed change: another.page');
	await writeFile(input, original);
	await writeFile(
		input,
		(await readFile(input, 'utf8')).replace(
			'reviewArtboard: ' + artboard,
			'reviewArtboard: designs/example/Elsewhere.html'
		)
	);
	git('commit', '-qam', 'different target board');
	const refused = await runHarness(['build', 'page', 'ExamplePage', '--plan'], root, false);
	expect(refused.stderr).toContain('does not match the target artboard');
}
