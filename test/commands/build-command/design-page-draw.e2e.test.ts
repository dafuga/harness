import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir, withTempRepo } from '../../support/temporary';
import {
	approvedBy,
	approvedPage,
	commands,
	mockDraw,
	pngSize,
	remindersFixtureDraw
} from './designPageDrawFixture';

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
	'drawer and review prompts forbid notes inside frame, short sidebars, hidden phone items, and mismatched chips',
	() =>
		withTempDir('design-draw-prompts-', async (root) => {
			const { receipt, asked } = await remindersFixtureDraw(root, 'approved');
			expect(receipt.status).toBe('review');
			for (const layout of ['desktop', 'tablet', 'phone']) {
				const prompt = asked.find((a) => a.stage === layout)!.prompt.toLowerCase();
				expect(prompt).toMatch(/designer note|explanatory note/);
				expect(prompt).toMatch(/100%|full.*artboard height/);
				expect(prompt).toMatch(/show n more/);
				expect(prompt).toMatch(/top (?:header )?bar/);
			}
			const review = asked.find((a) => a.stage === 'review')!.prompt.toLowerCase();
			expect(review).toMatch(/designer.*note|explanatory.*note/);
			expect(review).toMatch(/sidebar/);
			expect(review).toMatch(/show n more/);
			expect(review).toMatch(/top (?:header )?bar/);
			expect(review).toMatch(/all (?:three|3) sizes|across desktop, tablet and phone/);
		}),
	90_000
);

test(
	'self-check fails rejected HubRemindersPage round 1 renders (notes inside frame, short sidebar, missing Show N more, mismatched chips)',
	() =>
		withTempDir('design-draw-reminders-r1-', async (root) => {
			const { receipt } = await remindersFixtureDraw(root, 'rejected-round1');
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => p.artboard === 'Desktop' && /note/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Desktop' && /sidebar/i.test(p.problem))).toBe(
				true
			);
			expect(problems.some((p) => p.artboard === 'Tablet' && /note/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Tablet' && /chip/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /Show 3 more/i.test(p.problem))).toBe(
				true
			);
			expect(problems.some((p) => p.artboard === 'Phone' && /Show 2 more/i.test(p.problem))).toBe(
				true
			);
		}),
	90_000
);

test(
	'self-check fails rejected HubRemindersPage round 2 renders (note inside frame, tablet chips at bottom)',
	() =>
		withTempDir('design-draw-reminders-r2-', async (root) => {
			const { receipt } = await remindersFixtureDraw(root, 'rejected-round2');
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => p.artboard === 'Desktop' && /note/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Tablet' && /note/i.test(p.problem))).toBe(true);
			expect(
				problems.some((p) => p.artboard === 'Tablet' && /top bar|top header/i.test(p.problem))
			).toBe(true);
		}),
	90_000
);

test(
	'self-check compares all 3 sizes for the same content and catches cross-size drift',
	() =>
		withTempDir('design-draw-cross-size-', async (root) => {
			const itemDrift = await remindersFixtureDraw(root, 'approved', (layout, html) =>
				layout === 'tablet' ? html.replace('Order a birthday present', 'Buy a gift') : html
			);
			expect(itemDrift.receipt.status).toBe('blocked');
			expect(
				itemDrift.receipt.checks[0]?.problems.some(
					(p) => p.artboard === 'Tablet' && /Order a birthday present/i.test(p.problem)
				)
			).toBe(true);
			const missingCard = await remindersFixtureDraw(root, 'approved', (layout, html) =>
				layout === 'phone' ? html.replace('Personal', 'Errands') : html
			);
			expect(missingCard.receipt.status).toBe('blocked');
			expect(
				missingCard.receipt.checks[0]?.problems.some(
					(p) => p.artboard === 'Phone' && /Personal/i.test(p.problem)
				)
			).toBe(true);
		}),
	90_000
);

test(
	'self-check passes the approved HubRemindersPage renders',
	() =>
		withTempDir('design-draw-reminders-ok-', async (root) => {
			const { receipt } = await remindersFixtureDraw(root, 'approved');
			expect(receipt).toMatchObject({ status: 'review', fixRounds: 0, costUsd: 0 });
			expect(receipt.checks[0]?.problems).toEqual([]);
		}),
	90_000
);
