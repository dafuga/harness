import { expect, type Page } from '../../../../test/support/browserTest';

export const sizes = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 834, height: 1194 },
	phone: { width: 390, height: 844 }
};

const pages = [
	'Home',
	'Tasks',
	'Reminders',
	'Agents',
	'Projects',
	'Scheduled',
	'Plans',
	'Settings'
];

export async function checkShell(
	page: Page,
	size: keyof typeof sizes,
	capture: (name: string) => Promise<void>
) {
	const phone = size === 'phone';
	const nav = page.getByRole('navigation', { name: phone ? 'Main tabs' : 'Pages' });
	const shell = page.locator('.hs-shell');
	const { width, height } = sizes[size];
	for (const [index, title] of pages.entries()) {
		if (phone && index >= 4) {
			await nav.getByText('More', { exact: true }).click();
			await expect(page.locator('.hd-bar')).toBeHidden();
		}
		if (index > 0) await nav.getByRole('button', { name: new RegExp(`^${title}\\b`) }).click();
		await expect(shell.getByRole('heading', { name: title, exact: true, level: 1 })).toBeVisible();
		await capture(title.toLowerCase());
		expect(await shell.boundingBox(), `${title} shell starts at the viewport origin`).toMatchObject(
			{
				x: 0,
				y: 0,
				width,
				height
			}
		);
		const navigation = (await nav.boundingBox())!;
		const dock = (await page.locator('.hd-bar').boundingBox())!;
		const main = (await shell.locator('.hs-main').boundingBox())!;
		expect(navigation.x).toBe(0);
		expect(navigation.y + navigation.height).toBe(height);
		if (phone) expect(dock.y + dock.height).toBeLessThanOrEqual(navigation.y);
		expect(main.y + main.height).toBeLessThanOrEqual(dock.y);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
	}
}
