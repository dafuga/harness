import { checkContrast } from './hub-workspace-fixture';
import { expect, test, type Page, type Locator } from '../../../../test/support/browserTest';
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

const widths = [1440, 768, 390];
const screens = ['desktop', 'tablet', 'phone'].map((viewport, index) => ({
	state: 'v001',
	viewport,
	bytes: 100,
	sha256: String(index).repeat(64)
}));

async function checkScreenSizes(page: Page, modal: Locator, width: number) {
	const image = modal.getByRole('img', { name: 'hub.page.welcome · v001' });
	await expect(image).toBeVisible();
	await capture(page, 'ScreenSize');
	const picker = modal.getByRole('combobox', { name: 'Screen size' });
	await expect(picker).toBeVisible();
	await expect(picker.locator('..').locator('svg')).toBeVisible();
	await expect(picker.locator('option')).toHaveText(['desktop', 'tablet', 'phone']);
	const active = picker.locator('option:checked');
	await expect(active).toHaveText(screens[widths.indexOf(width)].viewport);
	await expect(modal.locator('button[aria-pressed]')).toHaveCount(0);
	for (const [index, key] of ['Home', 'ArrowDown', 'End'].entries()) {
		await picker.press(key);
		await expect(image).toHaveAttribute('src', new RegExp(screens[index].sha256));
		await expect
			.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
			.toBe(widths[index]);
		expect((await image.boundingBox())!.width).toBe(Math.min(width - 20, widths[index]));
	}
	await capture(page, 'PhoneSelection');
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
	await page.route(`**/api/projects/${atlas}/snapshot`, (route) =>
		route.fulfill({ json: { revision, entities: [entity], commits: [] } })
	);
	let opens = 0;
	await page.route(`**/api/projects/${atlas}/image?*`, (route) => {
		const hash = new URL(route.request().url()).searchParams.get('sha256');
		const width = widths[screens.findIndex((image) => image.sha256 === hash)];
		return route.fulfill({
			contentType: 'image/svg+xml',
			body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="300"><rect width="100%" height="100%" fill="#eee"/><text x="25" y="60" font-size="24">Welcome · ${width}px</text></svg>`
		});
	});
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
				design: { version, images: opens++ ? screens : [] }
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
	if (name !== 'Agents' && (await tabs.isVisible()))
		await tabs.getByText('More', { exact: true }).click();
	await page
		.getByRole('navigation')
		.getByRole('button', { name: new RegExp('^' + name + '( \\d+)?$') })
		.click();
	if (name === 'Projects')
		await expect(page.getByText('Welcome Page', { exact: true })).toBeVisible();
	if (name === 'Agents') return page.locator('[data-harness-component="agents-page"]');
	return page.getByRole('region', {
		name: name === 'Vault' ? 'Vault requests' : name,
		exact: true
	});
}

async function contract(page: Page, scope: Locator, id: string, name: string) {
	const summary = scope.locator('summary').filter({ hasText: 'How this page is made' });
	const part = scope.locator(`button[data-contract="${id}"]`);
	await expect(summary).toBeVisible();
	await expect(part).toBeHidden();
	await summary.click();
	await expect(part).toBeVisible();
	await expect(part).toHaveAccessibleName(name);
	await capture(page, id + '-expanded');
	await part.click();
	const panel = page.getByRole('dialog', { name, exact: true });
	await expect(panel.getByText('Design contract · ' + id, { exact: true })).toBeVisible();
	await capture(page, id + '-detail');
	await panel.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(panel).toBeHidden();
	await expect(part).toBeFocused();
}

async function checkPrototype(page: Page, size: (typeof sizes)[number]) {
	const region = await navigate(page, 'Projects');
	await region.getByRole('button', { name: 'Harness', exact: true }).click();
	await region.getByText('Welcome', { exact: true }).click();
	const opener = region.getByRole('button', { name: 'Open prototype' });
	await opener.click();
	const modal = page.getByRole('dialog', { name: 'hub.page.welcome' });
	await expect(modal.getByText('No design images published.')).toBeVisible();
	await capture(page, 'Prototype');
	expect(await modal.boundingBox()).toEqual({ x: 0, y: 0, ...size });
	await expect(modal.getByText('v001', { exact: true })).toBeVisible();
	const back = modal.getByRole('button', { name: 'Back', exact: true });
	const comments = modal.getByRole('button', { name: 'Comments, 0 open', exact: true });
	await expect(back.locator('svg')).toBeVisible();
	await expect(modal.getByRole('button', { name: /close/i })).toHaveCount(0);
	await expect(comments.locator('svg')).toBeVisible();
	await expect(comments).toHaveText('0');
	await expect(comments).toHaveAttribute('aria-expanded', 'false');
	await comments.click();
	await expect(comments).toHaveAttribute('aria-expanded', 'true');
	await expect(modal.getByText('This design is read-only.')).toBeVisible();
	await comments.click();
	await expect(modal.getByRole('region', { name: 'Comments' })).toBeHidden();
	await checkContrast(modal.getByText('No design images published.'));
	await back.click();
	await expect(opener).toBeFocused();
	await opener.press('Enter');
	await checkScreenSizes(page, modal, size.width);
	await page.keyboard.press('Escape');
	await expect(modal).toBeHidden();
	await expect(opener).toBeFocused();
}

for (const size of sizes) {
	test.describe(`Hub navigation at ${size.width}`, () => {
		test.use({ viewport: size, reducedMotion: 'reduce' });
		test.beforeEach(async ({ page }) => {
			test.setTimeout(60000);
			await chooseTheme(page, 'light');
		});

		for (const [route, id, name] of [
			['Projects', 'PartCard', 'Part card'],
			['Agents', 'AgentCard', 'Agent card'],
			['Vault', 'ListGroup', 'Group of rows']
		]) {
			test(`${route} returns focus to the selected contract`, async ({ page }) => {
				const region = await navigate(page, route);
				await expect(region).toBeVisible();
				await capture(page, route);
				await contract(page, route === 'Vault' ? region : page.locator('body'), id, name);
			});
		}

		test('signed-out visitors reach the sign-in gate', async ({ page }) => {
			await hostedFixture(page, { signedIn: false });
			await page.goto('/');
			const gate = page.getByRole('main', { name: 'Sign in to Harness' });
			await expect(gate.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			const box = await gate.locator('.card').boundingBox();
			const phone = size.width === 390;
			const top = ({ 390: 137, 768: 183 } as Record<number, number>)[size.width] ?? 152;
			expect(box?.width).toBe(phone ? 358 : 500);
			expect(Math.abs(box!.height - (phone ? 330 : 324))).toBeLessThan(4);
			expect(Math.abs(box!.y - top)).toBeLessThan(3);
			await capture(page, 'Sign-in');
			await checkContrast(gate.getByRole('button', { name: 'Sign in with Google' }));
		});

		test('a versioned project part opens its prototype', async ({ page }) => {
			await checkPrototype(page, size);
		});
	});
}
