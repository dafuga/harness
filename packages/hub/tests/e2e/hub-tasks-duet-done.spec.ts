import { expect, test } from '../../../../test/support/browserTest';

const SHOT_DIR = process.env.TASKS_DONE_SHOT_DIR;

const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900, split: true },
	{ name: 'tablet', width: 768, height: 1024, split: false },
	{ name: 'mobile', width: 390, height: 844, split: false }
] as const;

for (const vp of VIEWPORTS) {
	test(`Tasks shows Done only on Ready-for-you rows and keeps Reply (${vp.name})`, async ({
		page
	}) => {
		const errors: string[] = [];
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		page.on('pageerror', (err) => errors.push(err.message));

		await page.setViewportSize({ width: vp.width, height: vp.height });
		await page.goto('/tasks?demo=1');
		await expect(page.getByRole('heading', { name: 'All tasks', exact: true })).toBeVisible();

		// Done button shows only on the two "Ready for you" tasks.
		await expect(page.locator('.duet-done-btn')).toHaveCount(2);
		for (const title of ['Review Explore dark screenshots', 'Confirm dentist appointment']) {
			const readyRow = page.locator('.duet-row', { hasText: title });
			await expect(readyRow).toBeVisible();
			await expect(readyRow.locator('.duet-done-btn')).toHaveCount(1);
		}

		for (const title of [
			'Approve Duet Tasks rollout',
			'Rebuild Atlas search page for speed',
			'Renew Cedar staging certificate'
		]) {
			const row = page.locator('.duet-row', { hasText: title });
			await expect(row).toBeVisible();
			await expect(row.locator('.duet-done-btn')).toHaveCount(0);
		}

		// No horizontal overflow.
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(1);

		if (SHOT_DIR) {
			await page.screenshot({ path: `${SHOT_DIR}/tasks-duet-done-${vp.name}.png` });
		}

		// Open a Working task: no Done button in detail pane, Reply to task stays visible.
		await page
			.locator('.duet-row-main', { hasText: 'Rebuild Atlas search page for speed' })
			.click();
		await expect(page.locator('.duet-detail-done')).toHaveCount(0);
		await expect(page.getByPlaceholder('Reply to task')).toBeVisible();

		expect(errors).toEqual([]);
	});
}
