import { checkContrast } from './hub-workspace-fixture';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { atlas, hostedFixture } from './hosted-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { shot } from './hub-home-view-spec-fixture';

const sizes = [
	{ width: 390, height: 844 },
	{ width: 768, height: 1024 },
	{ width: 1440, height: 900 }
];

async function capture(page: Page, name: string) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all([...document.images].map((image) => image.decode()));
		await new Promise((ready) => requestAnimationFrame(() => requestAnimationFrame(ready)));
	});
	await shot(page, `${page.viewportSize()?.width}-${name}`);
}

async function mockProjects(page: Page) {
	const revision = { branch: 'main', commit: 'a'.repeat(40) };
	const part = 'hub.page.welcome';
	const version = 'v001';
	const entity = {
		id: part,
		title: 'Welcome',
		kind: 'page',
		category: 'pages',
		latestVersion: version,
		verification: 'verified',
		summary: 'Welcome screen'
	};
	await page.route('**/api/explore', (route) =>
		route.fulfill({
			json: {
				pages: [{ name: 'WelcomePage', kind: 'page', status: 'verified' }],
				components: [],
				factories: []
			}
		})
	);
	await page.route('**/api/explore/built/*', (route) => route.fulfill({ json: { parts: [] } }));
	await page.route(`**/api/projects/${atlas}/snapshot`, (route) =>
		route.fulfill({ json: { revision, entities: [entity], commits: [] } })
	);
	await page.route(`**/api/projects/${atlas}/platforms`, (route) =>
		route.fulfill({ json: { projectId: atlas, revision: revision.commit, platforms: [] } })
	);
	await page.route(`**/api/projects/${atlas}/apps`, (route) =>
		route.fulfill({
			json: { projectId: atlas, revision: revision.commit, environmentsInOrder: [] }
		})
	);
	await page.route(`**/api/projects/${atlas}/comments?*`, (route) =>
		route.fulfill({ json: { comments: [], replies: [] } })
	);
	await page.route(`**/api/prototypes/${part}?*`, (route) =>
		route.fulfill({
			json: {
				...revision,
				projectId: atlas,
				part,
				version,
				preview: 'b'.repeat(64),
				current: true,
				consumers: [],
				threads: [],
				design: { version, images: [] }
			}
		})
	);
}

async function navigate(page: Page, name: string) {
	await hubHomeFixture(page, 'default');
	if (name === 'Projects') await mockProjects(page);
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible({
		timeout: 30000
	});
	const tabs = page.getByRole('navigation', { name: 'Main tabs' });
	if (name === 'Vault' && (await tabs.isVisible()))
		await tabs.getByText('More', { exact: true }).click();
	await page
		.getByRole('navigation')
		.getByRole('button', { name: new RegExp('^' + name + '( \\d+)?$') })
		.click();
	if (name === 'Projects')
		await expect(page.getByText('Welcome Page', { exact: true })).toBeVisible();
	if (name === 'Agents') return page.locator('[data-harness-component="agents-page"]');
	if (name === 'Tasks') return page.locator('[data-harness-component="tasks-page"]');
	return page.getByRole('region', {
		name: name === 'Vault' ? 'Vault requests' : name,
		exact: true
	});
}

/** Approved prototype subtitle tops; the removed strip must not leave its space behind. */
const prototypeSubtitleTop: Record<number, number> = { 390: 66, 1440: 57 };

async function expectNoStripGap(page: Page, width: number) {
	const expected = prototypeSubtitleTop[width];
	if (expected === undefined) return;
	const subtitle = page.locator('[data-harness-component="tasks-page"] .head .sub');
	await expect(subtitle).toBeVisible();
	const top = (await subtitle.boundingBox())!.y;
	expect(Math.abs(top - expected), `subtitle top ${top}`).toBeLessThanOrEqual(4);
}

for (const size of sizes) {
	test.describe(`Hub navigation at ${size.width}`, () => {
		test.use({ viewport: size, reducedMotion: 'reduce' });
		test.beforeEach(async ({ page }) => {
			test.setTimeout(60000);
			await chooseTheme(page, 'light');
		});

		for (const route of ['Tasks', 'Projects', 'Agents', 'Vault']) {
			test(`${route} has no design-only "How this page is made" strip`, async ({ page }) => {
				const region = await navigate(page, route);
				await expect(page.getByText('How this page is made')).toHaveCount(0);
				await expect(region).toBeVisible();
				await capture(page, route);
				if (route === 'Vault') {
					await expect(page.getByRole('dialog')).toHaveCount(0);
					await expect(page.locator('[data-page="vault"]')).toBeVisible();
				}
				await expect(page.getByText('How this page is made')).toHaveCount(0);
				await expect(page.locator('button[data-contract]')).toHaveCount(0);
				if (route === 'Tasks') await expectNoStripGap(page, size.width);
			});
		}

		test('signed-out visitors reach the sign-in gate', async ({ page }) => {
			await hostedFixture(page, { signedIn: false });
			await page.goto('/');
			const gate = page.getByRole('main', { name: 'Sign in to Harness' });
			await expect(gate.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			await expect(gate.locator('.google-button')).toHaveCSS('color-scheme', 'normal');
			const box = await gate.locator('.card').boundingBox();
			const phone = size.width === 390;
			const top = phone ? 137 : size.width === 768 ? 183 : 152;
			expect(box?.width).toBe(phone ? 358 : 500);
			expect(Math.abs(box!.height - (phone ? 330 : 324))).toBeLessThan(4);
			expect(Math.abs(box!.y - top)).toBeLessThan(3);
			await capture(page, 'Sign-in');
			await checkContrast(gate.getByRole('button', { name: 'Sign in with Google' }));
		});

		test('a versioned project part opens its prototype', async ({ page }) => {
			const region = await navigate(page, 'Projects');
			await region.getByRole('button', { name: 'Harness · Shared', exact: true }).click();
			const origin = region.getByRole('button', { name: /Welcome/ });
			await origin.click();
			await page
				.getByRole('dialog', { name: 'Welcome', exact: true })
				.getByRole('button', { name: 'Open prototype' })
				.click();
			const modal = page.getByRole('dialog', { name: 'hub.page.welcome' });
			await expect(modal.getByText('No design images published.')).toBeVisible();
			await expect(modal.getByRole('button', { name: 'Comments, 0 open' })).toBeVisible();
			await capture(page, 'Prototype');
			await checkContrast(modal.getByText('No design images published.'));
			await modal.getByRole('button', { name: 'Back', exact: true }).click();
			await expect(modal).toHaveCount(0);
			await expect(origin).toBeFocused();
		});
	});
}

for (const width of [641, 768, 960, 961, 1440]) {
	test(`Opus sidebar keeps profile and quota reachable at ${width}`, async ({ page }) => {
		test.setTimeout(60000);
		await page.setViewportSize({ width, height: 900 });
		await chooseTheme(page, 'dark');
		await hubHomeFixture(page, 'default');
		await page.goto('/');
		const sidebar = page.getByRole('navigation', { name: 'Pages', exact: true });
		const profile = sidebar.locator('.oq-profile');
		await expect(profile).toBeInViewport({ ratio: 1, timeout: 15000 });
		await expect(sidebar).toHaveCSS('width', width <= 960 ? '66px' : '216px');
		await expect(sidebar.locator('.oq-button')).toBeInViewport({ ratio: 1 });
		await profile.click({ trial: true, timeout: 3000 });
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		await expect(profile).toBeInViewport({ ratio: 1 });
		await profile.click({ trial: true, timeout: 3000 });
		await capture(page, 'Sidebar-' + width);
	});
}
