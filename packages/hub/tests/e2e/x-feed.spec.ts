import { expect, test } from '../../../../test/support/browserTest';

const viewports = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 820, height: 1180 },
	phone: { width: 390, height: 844 }
};

for (const [device, viewport] of Object.entries(viewports)) {
	test(`X feed keeps fixture results private to the mock page (${device})`, async ({
		page
	}, info) => {
		await page.setViewportSize(viewport);
		const response = await page.goto('/x-feed');
		expect(response?.headers()['cache-control']).toBe('private, no-store');
		if (process.env.HARNESS_X_FEED_MOCK !== '1' || process.env.HARNESS_VERIFY === '1') {
			await expect(page.getByText('X feed is unavailable.')).toBeVisible();
			await expect(page.getByRole('button', { name: 'Following' })).toHaveCount(0);
			return;
		}
		await expect(page.getByText('MOCK', { exact: true })).toBeVisible();
		await page.getByRole('button', { name: 'Following' }).click();
		if (process.env.HARNESS_X_FEED_MOCK_CASE === 'rate-limited') {
			await expect(page.getByRole('alert')).toHaveText('X is limiting reads. Try again later.');
			await expect(page.getByText('No posts returned.')).toHaveCount(0);
			await page.screenshot({ path: info.outputPath('rate-limited.png') });
			return;
		}
		const posts = page.getByRole('region', { name: 'Following', exact: true });
		await expect(posts.getByRole('listitem')).toHaveCount(2);
		await expect(posts.getByRole('link').first()).toHaveAttribute(
			'href',
			'https://x.com/demo_publisher/status/1000001'
		);
		const horizontalOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > innerWidth
		);
		expect(horizontalOverflow).toBe(false);
		await page.screenshot({ path: info.outputPath('following.png') });
		await page.getByRole('button', { name: 'List posts' }).click();
		await expect(page.getByText('No posts returned.')).toBeVisible();
		await page.screenshot({ path: info.outputPath('empty-list.png') });
	});
}
