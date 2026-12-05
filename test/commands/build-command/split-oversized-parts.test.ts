import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from '../../support/temporary';
import { largeField, mockSplitPlan } from '../../support/build-plan-split-fixture';

test(
	'a mock plan splits oversized parts into children, each with its own crop',
	() =>
		withTempRepo(async ({ root, git }) => {
			const run = await mockSplitPlan(root, git);
			expect(run.stderr).toContain('MOCK');
			const result = JSON.parse(run.stdout);
			expect(result.generation.costUsd).toBe(0);
			const shared: { name: string; usedBy: string[]; image: string; decision: string }[] =
				result.shared;
			expect(shared.map((part) => [part.name, part.usedBy, part.decision])).toEqual([
				['Chore entry input', ['Chore entry'], 'new'],
				['Chore entry button', ['Chore entry'], 'new'],
				['Chore list row', ['Chore list'], 'new']
			]);
			const file = (name: string) => join(root, result.imageFolder, name);
			const crops = await Promise.all(shared.map((part) => readFile(file(part.image))));
			const sizes = crops.map((png) => [png.readUInt32BE(16), png.readUInt32BE(20)]);
			expect(new Set(crops.map((png) => png.toString('base64'))).size).toBe(3);
			// One row of the list, not the three of them with their frame.
			expect(sizes[2][1]).toBeLessThan(40);
			const check = JSON.parse(await readFile(file('check.json'), 'utf8'));
			expect(check).toMatchObject({ passed: true, shared: 3, pictures: 6 });
			const splits = JSON.parse(await readFile(file('split-parts.json'), 'utf8'));
			expect(splits.map((s: { parent: string; reason: string }) => [s.parent, s.reason])).toEqual([
				['Chore entry', 'holds more than one kind of control: input, button'],
				['Chore list', 'holds a repeated group together with its frame']
			]);
			expect(await readFile(file('plan.md'), 'utf8')).toContain('Chore list row');
		}),
	90000
);

test(
	'a child that would cover most of the artboard stays with its parent and the plan passes',
	() =>
		withTempRepo(async ({ root, git }) => {
			const run = await mockSplitPlan(root, git, largeField);
			expect(run.stderr).not.toContain('of the artboard');
			const result = JSON.parse(run.stdout);
			const shared: { name: string }[] = result.shared;
			expect(shared.map((part) => part.name)).toEqual(['Chore entry button', 'Chore list row']);
			const file = (name: string) => join(root, result.imageFolder, name);
			const check = JSON.parse(await readFile(file('check.json'), 'utf8'));
			expect(check).toMatchObject({ passed: true, shared: 2 });
			const splits = JSON.parse(await readFile(file('split-parts.json'), 'utf8'));
			expect(splits[0]).toMatchObject({ parent: 'Chore entry', unsplit: ['input'] });
		}),
	90000
);
