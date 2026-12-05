import { expect, test } from '../../../../test/support/browserTest';
import { recordedTracker, seedComputerWork } from '../../test/support/recordedTracker';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { expectNoSidewaysScroll, macAnswer, productionHome } from './hub-home-live-fixture';
import { usageQuota, usageReports } from './hub-home-usage-fixture';

test.setTimeout(90000);
for (const [device, width, height, theme] of [
	['desktop', 1440, 900, 'light'],
	['tablet', 834, 1194, 'dark'],
	['phone', 390, 844, 'light']
] as const) {
	test(`${device}: Home shows model usage for the last hour and 24 hours`, async ({ page }) => {
		const tracker = recordedTracker();
		await page.setViewportSize({ width, height });
		seedComputerWork(tracker);
		await chooseTheme(page, theme);
		const answer = await macAnswer(tracker);
		const now = Date.parse(tracker.recordedAt);
		const task = answer.liveOverview!.projects.flatMap((project) => project.rows)[0];
		task.title = 'Harness: a made-up task title long enough to need more than one line on a phone';
		await productionHome(page, {
			...answer,
			providers: { ...answer.providers, quota: usageQuota(now) },
			quotaUsage: usageReports(now, task.itemId)
		});
		await page.clock.setFixedTime(now);
		await page.goto('/');

		const section = page.getByRole('region', { name: 'Model usage' });
		const models = section.getByRole('list', { name: 'By model' });
		await expect(models.getByRole('listitem')).toHaveCount(2, { timeout: 20000 });
		await expect(models.getByRole('listitem').first()).toContainText('Claude Opus');
		await expect(models.getByRole('listitem').first()).toContainText('75%');
		await expect(section).toContainText(/Now: Claude.+Codex/);
		const toggle = await section.getByRole('button', { name: 'Last hour' }).boundingBox();
		expect(toggle!.height).toBeGreaterThanOrEqual(44);
		await expect(section).toContainText('Counted: daniel-primary-mbp, harbor-mbp-2.');
		await expect(section).toContainText('Not counted, no reading: dcnuc3.');
		await expect(section.getByRole('list', { name: 'Top tasks and sessions' })).toContainText(
			task.title
		);

		await expect(section).toContainText('Rows marked No price are left out of the shares.');
		await expect(section).toContainText('The Antigravity desktop app is not counted.');
		if (device === 'phone') {
			const row = section
				.getByRole('list', { name: 'Top tasks and sessions' })
				.getByRole('listitem')
				.filter({ hasText: task.title });
			const name = await row.getByTitle(task.title).boundingBox();
			expect(name!.width).toBeGreaterThanOrEqual((await row.boundingBox())!.width * 0.9);
		}

		await section.getByRole('button', { name: 'Last 24 hours' }).click();
		await expect(models.getByRole('listitem')).toHaveCount(4);
		await expect(section.getByRole('button', { name: 'Last 24 hours' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expectNoSidewaysScroll(page, width);
		if (process.env.TAKE_SCREENSHOT === 'true') {
			await section.scrollIntoViewIfNeeded();
			await section.screenshot({ path: test.info().outputPath(`usage-${device}.png`) });
			await page.screenshot({ path: test.info().outputPath(`usage-page-${device}.png`) });
		}
	});
}
