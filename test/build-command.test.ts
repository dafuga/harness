import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import {
	artboard,
	page,
	row,
	seedPage,
	seedArtboard,
	writeModelFixture
} from './support/build-plan-fixture';

test(
	'a page plan requires a matching design; component inventory remains read-only',
	() =>
		withTempRepo(async ({ root, git }) => {
			await seedPage(root);
			git('add', '.');
			git('commit', '-qm', 'catalog');
			const refs = git('show-ref');
			const failed = await runHarness(['build', 'page', 'ExamplePage', '--plan'], root, false);
			expect(failed.stderr).toContain('No matching committed design artboard');
			expect(failed.stderr).not.toContain('Plan model:');
			const component = await runHarness(['build', 'component', 'NewCard', '--plan'], root);
			expect(component.stdout).toContain('New card');
			expect(git('show-ref')).toBe(refs);
			expect(git('status', '--porcelain')).toBe('');
		}),
	30000
);

test(
	'page-only input produces a source-mapped plan, pictured controls and data rows without reference files',
	() =>
		withTempRepo(async ({ root, git }) => {
			await seedPage(root);
			await seedArtboard(root, 'First action');
			const env = await writeModelFixture(root);
			git('add', '.');
			git('commit', '-qm', 'design and inventory');
			const run = async () =>
				JSON.parse(
					(await runHarness(['build', 'page', 'ExamplePage', '--plan', '--json'], root, true, env))
						.stdout
				);
			const result = await run();
			expect(result.target).toBe(page);
			expect(result.sourceRevision).toBe(git('rev-parse', 'HEAD'));
			expect(result.generation.artboardBlob).toBe(git('rev-parse', 'HEAD:' + artboard));
			expect(result.modules).toContainEqual(
				expect.objectContaining({ title: 'First action', visible: true, ownership: 'shared' })
			);
			expect(result.modules).toContainEqual(
				expect.objectContaining({ id: row, status: 'existing' })
			);
			const saved = JSON.parse(await readFile(join(root, result.imageFolder, 'run.json'), 'utf8'));
			await checkReceipts(root, result.imageFolder, saved.result.generation.steps);
			const picture = saved.crops.find(
				(c: { element: { label: string }; id: string }) =>
					c.element.label === 'First action' && c.id === 'component.first-action'
			);
			expect(picture.selector).toMatch(/button$/);
			expect(
				(await readFile(join(root, result.imageFolder, picture.image))).subarray(1, 4).toString()
			).toBe('PNG');
			await mkdir(join(root, 'specification/features/planned'), { recursive: true });
			await writeFile(
				join(root, 'specification/features/planned/example.plan.json'),
				'HAND_AUTHORED_CANARY'
			);
			await seedArtboard(root, 'Second action');
			git('add', 'designs', 'specification');
			git('commit', '-qm', 'change design and install invalid decoy');
			const changed = await run();
			expect(changed.generation.artboardBlob).not.toBe(result.generation.artboardBlob);
			expect(changed.modules).toContainEqual(
				expect.objectContaining({ title: 'Second action', visible: true })
			);
			expect(changed.modules.some((p: { title: string }) => p.title === 'First action')).toBe(
				false
			);
		}),
	45000
);

async function checkReceipts(root: string, folder: string, steps: { stage: string }[]) {
	expect(steps.map((s: { stage: string }) => s.stage)).toEqual(['data', 'main', 'shared']);
	for (const stage of ['data', 'main', 'shared']) {
		const receipt = JSON.parse(
			await readFile(join(root, folder, 'step-' + stage + '-1.json'), 'utf8')
		);
		expect(receipt.validation).toBe('passed');
		expect(receipt.measurement).toMatchObject({ stage, attempt: 1, costUsd: 0 });
	}
}
