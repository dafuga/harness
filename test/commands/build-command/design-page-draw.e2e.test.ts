import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir, withTempRepo } from '../../support/temporary';
import { approvedBy, approvedPage, commands, mockDraw, pngSize } from './designPageDrawFixture';

const sizes = ['1440x900', '834x1194', '390x844'];

test(
	'a mock design draw renders three sizes in light and dark, then asks one review',
	() =>
		withTempDir('design-draw-', async (root) => {
			const { receipt, paid, stderr, exitCode } = await mockDraw(root, ['Pilot']);
			expect(receipt).toMatchObject({ status: 'review', fixRounds: 0, costUsd: 0, budgetUsd: 2 });
			expect(receipt.mock).toMatch(/^MOCK/);
			expect(stderr).toContain('MOCK mode: no model is called.');
			expect(exitCode).toBe(0);
			expect(receipt.artboards.map((a) => a.name)).toEqual(['Desktop', 'Tablet', 'Phone']);
			expect(receipt.artboards.map((a) => a.size)).toEqual(sizes);
			expect(receipt.pictures.map((p) => pngSize(join(root, p)))).toEqual(
				sizes.flatMap((size) => [size, size])
			);
			for (const i of [0, 2, 4]) {
				const light = readFileSync(join(root, receipt.pictures[i]));
				expect(light.equals(readFileSync(join(root, receipt.pictures[i + 1])))).toBe(false);
			}
			expect(commands(receipt.tracker, 'flag')).toHaveLength(1);
			expect(receipt.review!.question).toMatch(/^Review the design \([0-9a-f]{12}\)\?$/);
			expect(commands(receipt.tracker, 'flag')[0]).toContain(receipt.review!.question);
			expect(commands(receipt.tracker, 'flag')[0]).toContain(receipt.review!.design);
			expect(await approvedBy(receipt)).toMatchObject({ decision: 'approved', canvas: 'pilot' });
			expect(existsSync(join(root, 'designs'))).toBe(false);
			expect(paid).toBe('');
		}),
	90_000
);

test(
	'a design that passes after one fix round is asked for review once',
	() =>
		withTempDir('design-draw-fix-', async (root) => {
			const { receipt, paid } = await mockDraw(root, ['Pilot'], 'design-fix');
			expect(receipt).toMatchObject({ status: 'review', fixRounds: 1 });
			expect(receipt.checks.map((c) => c.problems.length)).toEqual([1, 0]);
			expect(commands(receipt.tracker, 'flag')).toHaveLength(1);
			expect(commands(receipt.tracker, 'add').map((a) => a[1])).toEqual(['Review design: Pilot']);
			expect(paid).toBe('');
		}),
	90_000
);

test(
	'a design still failing after two fix rounds opens one small item and asks no review',
	() =>
		withTempDir('design-draw-fail-', async (root) => {
			const { receipt, exitCode } = await mockDraw(root, ['Pilot'], 'design-fail');
			expect(receipt).toMatchObject({ status: 'blocked', fixRounds: 2 });
			expect(receipt.checks).toHaveLength(3);
			expect(receipt.review).toBeUndefined();
			expect(commands(receipt.tracker, 'flag')).toEqual([]);
			expect(commands(receipt.tracker, 'artifact')).toEqual([]);
			expect(commands(receipt.tracker, 'add').map((a) => a[1])).toEqual([
				'Design self-check failed: Pilot'
			]);
			expect(receipt.failure!.title).toBe('Design self-check failed: Pilot');
			expect(exitCode).toBe(1);
		}),
	90_000
);

test(
	'an approved page is only drawn again with --redraw, from its approved artboards',
	() =>
		withTempRepo(async (repository) => {
			await approvedPage(repository);
			const kept = await mockDraw(repository.root, ['Pilot']);
			expect(kept.receipt).toMatchObject({ status: 'approved', costUsd: 0 });
			const { receipt, paid } = await mockDraw(repository.root, ['Pilot', '--redraw']);
			expect(receipt.status).toBe('review');
			expect(receipt.references).toHaveLength(2);
			expect(receipt.artboards.map((a) => a.size)).toEqual(['1440x900', '834x1194', '390x1000']);
			expect(repository.git('status', '--porcelain', '--', 'designs')).toBe('');
			expect(paid).toBe('');
		}),
	120_000
);

test(
	'a mock design draw that crosses the $2 spend cap stops and raises one CoS question',
	() =>
		withTempDir('design-draw-cap-', async (root) => {
			const { receipt, paid, exitCode } = await mockDraw(root, ['Pilot'], 'design-over-budget');
			expect(receipt).toMatchObject({ status: 'blocked', budgetUsd: 2 });
			expect(receipt.costUsd).toBeGreaterThan(2);
			expect(receipt.review).toBeUndefined();
			expect(commands(receipt.tracker, 'artifact')).toEqual([]);
			expect(commands(receipt.tracker, 'flag')).toHaveLength(1);
			expect(receipt.failure?.title).toBe('Design spend cap reached: Pilot');
			expect(exitCode).toBe(1);
			expect(paid).toBe('');
		}),
	90_000
);

test(
	'harness design page --mock runs on claude-haiku-5-5:max and refuses non-Haiku models',
	() =>
		withTempDir('design-draw-haiku-only-', async (root) => {
			const { receipt, paid, exitCode } = await mockDraw(root, [
				'Pilot',
				'--model',
				'claude-haiku-5-5:max'
			]);
			expect(exitCode).toBe(0);
			expect(receipt.status).toBe('review');
			expect(receipt.attempts.map((a) => [a.stage, a.model, a.effort])).toEqual([
				['desktop', 'claude-haiku-5-5', 'max'],
				['tablet', 'claude-haiku-5-5', 'max'],
				['phone', 'claude-haiku-5-5', 'max'],
				['review', 'claude-haiku-5-5', 'max']
			]);
			expect(paid).toBe('');
			await expect(
				mockDraw(root, ['Pilot', '--model', 'antigravity-claude-sonnet-5-5'])
			).rejects.toThrow(/--model must be haiku or claude-haiku-5-5:max/);
		}),
	90_000
);

test(
	'harness design page --mock stays on Haiku max for draw, vision review, and fix rounds without escalating',
	() =>
		withTempDir('design-draw-haiku-no-escalate-', async (root) => {
			const pass = await mockDraw(root, ['Pilot', '--model', 'haiku'], 'success');
			expect(pass.exitCode).toBe(0);
			expect(pass.receipt.attempts.map((a) => [a.stage, a.model, a.effort])).toEqual([
				['desktop', 'claude-haiku-5-5', 'max'],
				['tablet', 'claude-haiku-5-5', 'max'],
				['phone', 'claude-haiku-5-5', 'max'],
				['review', 'claude-haiku-5-5', 'max']
			]);
			expect(pass.paid).toBe('');

			const fixed = await mockDraw(root, ['Pilot'], 'design-fix');
			expect(fixed.exitCode).toBe(0);
			expect(fixed.receipt.fixRounds).toBe(1);
			expect(fixed.receipt.attempts.map((a) => [a.stage, a.model, a.effort])).toEqual([
				['desktop', 'claude-haiku-5-5', 'max'],
				['tablet', 'claude-haiku-5-5', 'max'],
				['phone', 'claude-haiku-5-5', 'max'],
				['review', 'claude-haiku-5-5', 'max'],
				['phone', 'claude-haiku-5-5', 'max'],
				['review', 'claude-haiku-5-5', 'max']
			]);
			expect(fixed.paid).toBe('');
		}),
	90_000
);
