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

async function checkContrast(label: Locator) {
	const ratio = await label.evaluate((element) => {
		const luminance = (css: string) => {
			const channels = css
				.match(/\d+/g)!
				.slice(0, 3)
				.map((value) => {
					const c = Number(value) / 255;
					return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
				});
			return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
		};
		const foreground = luminance(getComputedStyle(element).color);
		for (let node: Element | null = element; node; node = node.parentElement) {
			const color = getComputedStyle(node).backgroundColor;
			if (!color.startsWith('rgb(')) continue;
			const background = luminance(color);
			return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
		}
		throw Error('Expected an opaque surface');
	});
	expect(ratio).toBeGreaterThanOrEqual(4.5);
}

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
	await page.route(`**/api/projects/${atlas}/snapshot`, (route) =>
		route.fulfill({ json: { revision, entities: [entity], commits: [] } })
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
			await capture(page, 'Sign-in');
			await checkContrast(gate.getByRole('button', { name: 'Sign in with Google' }));
		});

		test('a versioned project part opens its prototype', async ({ page }) => {
			const region = await navigate(page, 'Projects');
			await region.getByRole('button', { name: 'Harness', exact: true }).click();
			await region.getByText('Welcome', { exact: true }).click();
			await region.getByRole('button', { name: 'Open prototype' }).click();
			const modal = page.getByRole('dialog', { name: 'hub.page.welcome' });
			await expect(modal.getByText('No design images published.')).toBeVisible();
			await expect(modal.getByRole('button', { name: 'Comments (0)' })).toBeVisible();
			await capture(page, 'Prototype');
			await checkContrast(modal.getByText('No design images published.'));
		});
	});
}
