import { expect, test } from 'vitest';
import { withTempDir } from '../../support/temporary';
import { remindersFixtureDraw } from './designPageDrawFixture';

test(
	'self-check avoids false positives on quiet summary copy and card-body wrappers',
	() =>
		withTempDir('design-defects-safe-', async (root) => {
			const { receipt } = await remindersFixtureDraw(root, 'approved', (layout, html) => {
				let next = html.replace('11 in the next 14 days · 2 due now', 'All reminders are shown.');
				if (layout === 'phone') {
					next = next.replace('<ul class="rows">', '<div class="card-body"><ul class="rows">');
					next = next.replace('</ul>', '</ul></div>');
				}
				return next;
			});
			expect(receipt).toMatchObject({ status: 'review', fixRounds: 0, costUsd: 0 });
			expect(receipt.checks[0]?.problems).toEqual([]);
		}),
	90_000
);

test(
	'self-check catches extra non-desktop cards/actions, .pill chips, and duplicate badge counts',
	() =>
		withTempDir('design-defects-edge-', async (root) => {
			const extraCard = await remindersFixtureDraw(root, 'approved', (layout, html) =>
				layout === 'tablet'
					? html
							.replace(
								'<div class="cols">',
								'<div class="cols"><section class="card"><h2>Archive</h2><div class="row"><div class="t"><strong>Old item</strong></div></div></section>'
							)
							.replace(
								'New reminder</span>',
								'New reminder</span><button class="btn">Filter</button>'
							)
					: html
			);
			const cardProblems = extraCard.receipt.checks[0]?.problems ?? [];
			expect(cardProblems.some((p) => p.artboard === 'Tablet' && /Archive/i.test(p.problem))).toBe(
				true
			);
			expect(cardProblems.some((p) => p.artboard === 'Tablet' && /filter/i.test(p.problem))).toBe(
				true
			);
			const pillMismatch = await remindersFixtureDraw(root, 'approved', (_layout, html) =>
				html.replaceAll('class="chip ', 'class="pill ').replace('3 need you', '2 need you')
			);
			expect(pillMismatch.receipt.status).toBe('blocked');
			expect(
				pillMismatch.receipt.checks[0]?.problems.some(
					(p) => p.artboard === 'Phone' && /miss count 2/i.test(p.problem)
				)
			).toBe(true);
		}),
	90_000
);
