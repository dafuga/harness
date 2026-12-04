import { expect, test, type Page } from '../../../../test/support/browserTest';
import { appBoard, type AppSurface } from './app-board-fixture';

/**
 * Captures each state of the approved board designs from the app renderer over MOCK data, named
 * as its design screen, for a side-by-side comparison. Runs only where a folder is named.
 */
const folder = process.env.BOARD_SHOTS;
test.skip(!folder, 'BOARD_SHOTS names the folder for design comparison captures.');
test.setTimeout(60000);
test.use({ timezoneId: 'Europe/Lisbon', deviceScaleFactor: 2 });

const blocked = (page: Page) =>
	page.getByRole('group', { name: 'Show one column' }).getByText('Waiting').click();
const dock = (page: Page) => page.locator('.hd-launch').click();
const answer = (page: Page) =>
	page
		.getByRole('region', { name: 'Needs you' })
		.getByRole('button', { name: 'Answer' })
		.first()
		.click();

const states: [string, AppSurface, (page: Page) => Promise<unknown>][] = [
	['BoardDesktop', 'mac', async () => {}],
	['BoardDesktopDock', 'mac', dock],
	[
		'BoardDesktopChat',
		'mac',
		async (page) => {
			await dock(page);
			await page.locator('.hd-row-asks').first().click();
		}
	],
	['BoardDesktopDetail', 'mac', answer],
	[
		'DockOtherPage',
		'mac',
		async (page) => {
			await page.goto('/tracker?view=work');
			await expect(page.locator('.hd-launch')).toBeVisible();
		}
	],
	['BoardPhone', 'phone', async () => {}],
	['BoardPhoneBlocked', 'phone', blocked],
	['BoardPhoneDock', 'phone', dock],
	['BoardPhoneDetail', 'phone', answer]
];

for (const scheme of ['light', 'dark'] as const)
	for (const [name, surface, act] of states)
		test(`${name} (${scheme})`, async ({ page }) => {
			await appBoard(page, surface, { scheme });
			/** The first page of a run waits for the preview server to compile the app. */
			await expect(page.locator('.hb-card[data-needs]')).toHaveCount(3, { timeout: 30_000 });
			await expect(page.locator('.hd-launch')).toBeVisible();
			await act(page);
			await page.waitForTimeout(500);
			await page.screenshot({ path: `${folder}/${name}.${scheme}.png` });
		});
