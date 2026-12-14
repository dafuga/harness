import { expect, test } from '../../../../test/support/browserTest';

const cookie = (letter: string) => '__Host-harness_session=' + letter.repeat(43);
const api = '/api/preview-explorer/';
const routes = [
	'projects',
	'harness',
	'harness/parts',
	'harness/parts/pages',
	'harness/parts/components',
	'harness/parts/factories',
	'harness/parts/pages/hub.page.root',
	'harness/parts/components/hub.component.account-menu',
	'harness/parts/factories/BuildFactory',
	'harness/images/BuildFactory'
];

test('local D1 sessions only allow offline linked account GET, including on warm cache', async ({
	request,
	baseURL
}) => {
	expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
	for (const route of routes) {
		const url = api + route;
		const ok = await request.get(url, { headers: { cookie: cookie('a') } });
		expect(ok.status(), route).toBe(200);
		expect(ok.headers()['cache-control']).toContain('no-store');
		for (const [letter, status] of [
			['', 401],
			['b', 403],
			['c', 503]
		] as const) {
			const res = await request.get(url, { headers: letter ? { cookie: cookie(letter) } : {} });
			expect(res.status(), route).toBe(status);
			expect(await res.text()).toBe('');
		}
		expect((await request.post(url, { headers: { cookie: cookie('a') } })).status()).toBe(405);
	}
});
for (const width of [390, 768, 1440]) {
	test('browse linked project at ' + width, async ({ page, baseURL }) => {
		const url = new URL(baseURL!);
		expect(url.hostname).toBe('127.0.0.1');
		await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
		await page.context().addCookies([
			{
				name: '__Host-harness_session',
				value: 'a'.repeat(43),
				url: 'https://127.0.0.1/',
				secure: true,
				sameSite: 'Strict'
			}
		]);
		async function capture(name: string) {
			await expect(
				page.getByText(/Loading (Projects|Pages|Components|Factories|Parts)/i)
			).toHaveCount(0);
			await page.evaluate(
				() =>
					new Promise((resolve) =>
						requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))
					)
			);
			await page.evaluate(() => document.fonts.ready);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
				width + 1
			);
			await expect(page.getByText('Reports Portal', { exact: true })).toHaveCount(0);
			await page.screenshot({
				path: process.env.LIVE3_PICTURES + '/' + width + '-' + name + '.png'
			});
		}
		await page.goto('/preview/projects');
		await expect(page.getByText('dafuga/harness', { exact: true })).toBeVisible();
		const revision = page.locator('details[data-revision] summary').first();
		await expect(revision).toHaveText(/^[a-f0-9]{8}$/);
		await expect(revision).toHaveAttribute('title', /^[a-f0-9]{40}$/);
		await revision.click();
		await expect(page.locator('details[data-revision]').first()).toHaveAttribute('open', '');
		await revision.click();
		await expect(page.locator('[data-refresh]')).toContainText(
			/Updated \d{4}-\d{2}-\d{2}.*next preview build/
		);
		await capture('projects');
		await page.locator('.open-project').click();
		await expect(page.locator('#pg-parts')).toBeVisible();
		await capture('project');
		await page.locator('#pg-parts').click();
		await expect(page.locator('[data-part=ProjectParts]')).toBeVisible();
		await capture('parts');
		for (const kind of ['pages', 'components', 'factories']) {
			await page
				.locator('.ex-tabs a[href$="/' + kind + '"]')
				.first()
				.click();
			await expect(
				page.locator('[data-part="Project' + kind[0].toUpperCase() + kind.slice(1) + '"]')
			).toBeVisible();
			if (kind !== 'factories')
				await expect(page.locator('a.part-row')).toHaveCount(kind === 'pages' ? 68 : 470);
			const item = page.locator('a[href*="/parts/' + kind + '/"]').first();
			await expect(item).toBeVisible();
			if (kind !== 'factories') {
				await expect(page.locator('a.part-row').first()).toBeVisible();
				await expect(page.getByText('No screenshot yet')).toHaveCount(0);
				const start = (selector: string) =>
					page
						.locator(selector)
						.first()
						.locator('strong')
						.evaluate((el) => el.getBoundingClientRect().left);
				expect(await start('a.part-row:has(img)')).toBeCloseTo(
					await start('a.part-row:has(.placeholder)'),
					0
				);
			}
			await capture(kind);
			await item.click();
			await expect(
				page.getByRole('region', { name: 'Source code' }).locator('a').first()
			).toHaveAttribute('href', /^https:\/\/github.com\/dafuga\/harness\/blob\/[a-f0-9]{40}\//);
			if (kind !== 'factories') {
				const thumb = page.locator('.ex-gallery-shot img').first();
				if (kind === 'pages')
					await expect(page.getByText('Verification: Not recorded', { exact: true })).toBeVisible();
				await thumb.scrollIntoViewIfNeeded();
				await thumb.evaluate((img: HTMLImageElement) => img.decode());
				expect(
					await thumb.evaluate((img) => img.getBoundingClientRect().height)
				).toBeLessThanOrEqual(352);
				await page.evaluate(() => window.scrollTo(0, 0));
				await expect(page.locator('.ex-gallery-caption').first()).toHaveText(
					/Recorded \d{4}-\d{2}-\d{2}/
				);
			}
			if (kind === 'components' && width > 760) {
				const types = page.locator('td[data-label="Type"]');
				expect(await types.count()).toBeGreaterThan(0);
				expect(
					await types.evaluateAll((cells) =>
						cells.every((c) => c.getBoundingClientRect().width >= 96)
					)
				).toBe(true);
			}
			await page.evaluate(async () =>
				Promise.all(
					Array.from(document.images)
						.filter((i) => i.loading !== 'lazy')
						.map((i) => i.decode())
				)
			);
			await capture(kind + '-detail');
			if (kind !== 'factories') {
				await page.locator('.ex-gallery-shot').first().click();
				const large = page.locator('.ex-gallery-lightbox img').first();
				await expect(large).toBeVisible();
				await large.evaluate((i: HTMLImageElement) => i.decode());
				await expect(page.locator('.zoom-bar button').last()).toHaveAttribute(
					'aria-pressed',
					'true'
				);
				const geometry = await large.evaluate((img) => {
					const rect = img.getBoundingClientRect(),
						stage = img.closest('.stage')!.getBoundingClientRect();
					const style = getComputedStyle(document.querySelector('.zoom-bar button:last-of-type')!);
					return {
						dx: Math.abs(rect.x + rect.width / 2 - stage.x - stage.width / 2),
						dy: Math.abs(rect.y + rect.height / 2 - stage.y - stage.height / 2),
						inside: rect.bottom <= innerHeight && rect.right <= innerWidth,
						ink: style.color,
						bg: style.backgroundColor
					};
				});
				expect(geometry.dx).toBeLessThan(2);
				expect(geometry.dy).toBeLessThan(2);
				expect(geometry.inside).toBe(true);
				expect(geometry.ink).not.toEqual(geometry.bg);
				console.log('zoom inks', geometry.ink, geometry.bg);
				await capture(kind + '-picture');
				await page.keyboard.press('Escape');
				await expect(large).toHaveCount(0);
			}
			const code = page.getByRole('region', { name: 'Source code' }).locator('code').first();
			await expect(code).toBeVisible();
			expect((await code.textContent())!.length).toBeGreaterThan(24);
			await code.evaluate((el) => el.closest('details')!.scrollIntoView({ block: 'start' }));
			expect(await code.evaluate((el) => getComputedStyle(el).tabSize)).toBe('2');
			const link = page.getByText('Open on GitHub', { exact: true }).first();
			await expect(link).toHaveCSS('text-decoration-line', 'underline');
			expect(
				await code.evaluate(
					(el) =>
						el.getBoundingClientRect().top -
						el.closest('details')!.querySelector('a')!.getBoundingClientRect().bottom
				)
			).toBeGreaterThan(8);
			await page.locator('main.content').evaluate((el) => (el.scrollTop = el.scrollHeight));
			expect(
				await page.evaluate(
					() =>
						document.querySelector('main.content')!.getBoundingClientRect().bottom <=
						document.querySelector('.corner-actions')!.getBoundingClientRect().top
				)
			).toBe(true);
			await code.evaluate((el) => el.closest('details')!.scrollIntoView({ block: 'start' }));
			await capture(kind + '-code');
			await page.evaluate(() => window.scrollTo(0, 0));
		}
		await page.goto('/preview/projects/harness/parts/components/hub.component.login-panel');
		await expect(page.getByText('No picture yet', { exact: true })).toBeVisible();
		await capture('missing');
	});
}
