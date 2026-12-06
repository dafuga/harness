import { expect, test } from 'vitest';
import { withTempDir } from '../../support/temporary';
import { pageFixtureDraw, remindersFixtureDraw } from './designPageDrawFixture';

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

test(
	'HubWorkDialog redraw self-check ignores host-page cards behind modal and adjusts overlay review prompt',
	() =>
		withTempDir('design-draw-workdialog-wxp5wq-', async (root) => {
			const { receipt, asked } = await pageFixtureDraw(root, {
				page: 'HubWorkDialog',
				subdir: 'hub-work-dialog-wxp5wq',
				withReferences: true,
				mutate: (layout, html) => (layout === 'phone' ? html.replace('390x1060', '390x844') : html)
			});
			expect(receipt.status).toBe('review');
			expect(receipt.checks[0]?.problems).toEqual([]);
			const review = asked.find((a) => a.stage === 'review')?.prompt ?? '';
			expect(review).not.toMatch(
				/phone uses compact icon badges with counts in the top header bar/i
			);
			expect(review).toMatch(/phone dialog\/sheet|host-page/i);
			expect(review).toMatch(/approved reference/i);
			expect(review).toMatch(/same rows as desktop/i);
			expect(review).toMatch(/dimmed host-page/i);
			expect(review).toMatch(/one finding per affected artboard/i);
		}),
	90_000
);
