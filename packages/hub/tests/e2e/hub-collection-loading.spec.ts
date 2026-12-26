import { expect, test, type Locator, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { boardAnswer } from './hub-home-board-fixture';
import { homeClock } from './hub-home-fixture-data';
import { hubHomeFixture } from './hub-home-fixture';
import { shot } from './hub-home-view-spec-fixture';

const collections = [
	['tasks', 'TasksPage', '.task-skeleton', '[data-part="TaskBoard"]'],
	['plans', 'PlansPage', '.plans-skel-card', '[data-part="PlanCard"]'],
	['reminders', 'SchedulesPage', '.skeleton, .compact-skeleton', '[data-id="sample"]']
] as const;

async function checkBlocks(blocks: Locator, theme: string) {
	await expect(blocks).toHaveCount(6);
	const paint = await blocks.evaluateAll((nodes) => {
		const context = document.createElement('canvas').getContext('2d')!;
		return nodes.map((node) => {
			const style = getComputedStyle(node);
			const rect = node.getBoundingClientRect();
			context.clearRect(0, 0, 1, 1);
			context.fillStyle = style.backgroundColor;
			context.fillRect(0, 0, 1, 1);
			return {
				height: rect.height,
				fits: rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth,
				radius: style.borderRadius,
				hidden: !!node.closest('[aria-hidden="true"]'),
				pixel: [...context.getImageData(0, 0, 1, 1).data]
			};
		});
	});
	for (const { pixel, ...shape } of paint) {
		expect(shape).toEqual({ height: 120, fits: true, radius: '14px', hidden: true });
		// Low alpha introduces rounding when the canvas unpremultiplies each channel.
		expect(pixel[3]).toBe(46);
		const ink = theme === 'dark' ? [245, 244, 241] : [25, 25, 25];
		ink.forEach((channel, i) => expect(Math.abs(pixel[i] - channel)).toBeLessThanOrEqual(3));
	}
}

async function capture(page: Page, label: string) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(
			[...document.images].filter((image) => image.clientWidth).map((i) => i.decode())
		);
		await new Promise((ready) => requestAnimationFrame(() => requestAnimationFrame(ready)));
	});
	await shot(page, label);
}

for (const [route, part, selector, filled] of collections) {
	for (const theme of ['dark', 'light'] as const) {
		test(`${route} loading blocks and recovery in ${theme}`, async ({ page }) => {
			test.setTimeout(90000);
			await chooseTheme(page, theme);
			await page.emulateMedia({ reducedMotion: 'reduce' });
			const fixture = await hubHomeFixture(page, 'loading');
			if (route === 'tasks') Object.assign(fixture.snapshot, boardAnswer({}));
			if (route === 'reminders') {
				fixture.snapshot.reminders = [
					{
						itemId: 'sample',
						title: 'Review draft',
						project: null,
						at: new Date(homeClock).toISOString(),
						updatedAt: new Date(homeClock).toISOString(),
						repeats: null,
						group: 'personal'
					}
				];
			}
			await page.routeWebSocket('**/api/sync/v1/live', () => {});
			await page.goto('/?page=' + route);
			const panel = page.locator(`[data-part="${part}"]`);
			const blocks = panel.locator(selector);
			await expect(blocks.first()).toBeVisible({ timeout: 30000 });
			await expect(panel.locator(filled)).toHaveCount(0);
			if (route === 'reminders') await expect(panel.getByRole('status')).toHaveText('Loading…');
			else if (route === 'plans') await expect(panel).toHaveAttribute('aria-busy', 'true');
			else await expect(panel.locator('.tasks-loading')).toHaveAttribute('aria-busy', 'true');
			for (const [width, height] of [
				[390, 844],
				[834, 1194],
				[1440, 900]
			]) {
				await page.setViewportSize({ width, height });
				await checkBlocks(blocks, theme);
				await capture(page, `${route}-${theme}-loading-${width}`);
			}
			fixture.release();
			await expect(panel.locator(filled).first()).toBeVisible();
			await expect(blocks).toHaveCount(0);
			await expect(panel).not.toHaveAttribute('aria-busy', 'true');
			await expect(panel.locator('[aria-busy=true]')).toHaveCount(0);
		});
	}
}
