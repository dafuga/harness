import type { Page } from '@playwright/test';
import { expect, test } from '../../../../test/support/browserTest';
import { overviewFixture, open, viewports } from './tracker-overview-fixture';

test.setTimeout(90_000);

const shown = [viewports[0]!, viewports[2]!];
const denied = {
	status: 403,
	text: 'Forbidden',
	reason: 'The server refuses a repository the account does not administer, on purpose.'
};

/** Opens the dialog over the projects list; GitHub and projects are synthetic fixtures. */
async function openDialog(page: Page, index: number) {
	const fixture = await overviewFixture(page, 'ready');
	await open(page, shown[index]!, '/projects');
	await page.getByRole('button', { name: 'New project', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'New project' });
	await expect(dialog.getByText('Connected as ada-example.')).toBeVisible();
	return { dialog, ...fixture };
}

const box = async (page: Page, selector: string) =>
	(await page.locator(`.new-project-dialog ${selector}`).first().boundingBox())!;

for (const [index, viewport] of shown.entries()) {
	test(`the New project dialog reads in the light theme at ${viewport.id}`, async ({
		page
	}, testInfo) => {
		await page.addInitScript(() => localStorage.setItem('harness.theme', 'light'));
		const { dialog } = await openDialog(page, index);
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
		await expect(dialog.getByRole('button', { name: 'Create project' })).toBeDisabled();
		await page.screenshot({
			animations: 'disabled',
			caret: 'hide',
			scale: 'css',
			path: testInfo.outputPath(`new-project-light-${viewport.id}.png`)
		});
	});

	test(`the New project dialog matches the approved layout at ${viewport.id}`, async ({
		page
	}, testInfo) => {
		const { dialog } = await openDialog(page, index);
		const create = dialog.getByRole('button', { name: 'Create project' });
		await expect(create).toBeDisabled();
		await expect(dialog.getByRole('textbox', { name: 'Project name' })).toHaveAttribute(
			'maxlength',
			'80'
		);
		const frame = (await dialog.boundingBox())!;
		const repository = await box(page, 'select');
		const name = await box(page, 'input');
		const submit = (await create.boundingBox())!;
		const foot = await box(page, '.project-create-foot');
		const phone = viewport.id === 'mobile';
		expect(Math.round(frame.width)).toBe(phone ? 390 : 520);
		if (phone) expect(Math.round(frame.height)).toBe(viewport.height);
		else expect(Math.abs(frame.height - 412)).toBeLessThanOrEqual(8);
		const field = phone ? 52 : 42;
		expect(Math.round(repository.height)).toBe(field);
		expect(Math.round(name.height)).toBe(field);
		expect(Math.round(submit.height)).toBe(phone ? 52 : 44);
		for (const control of [repository, name, submit]) {
			expect(Math.abs(control.x - frame.x - (phone ? 20 : 25))).toBeLessThanOrEqual(1);
			expect(Math.abs(control.width - (frame.width - (phone ? 40 : 50)))).toBeLessThanOrEqual(2);
		}
		expect(Math.abs(frame.y + frame.height - (foot.y + foot.height))).toBeLessThanOrEqual(1.5);
		await testInfo.attach(`new-project-${viewport.id}.png`, {
			body: await page.screenshot({
				animations: 'disabled',
				caret: 'hide',
				scale: 'css',
				path: testInfo.outputPath(`new-project-${viewport.id}.png`)
			}),
			contentType: 'image/png'
		});
	});
}

test('Close, Escape and the backdrop dismiss the dialog and it reopens empty', async ({ page }) => {
	const { dialog } = await openDialog(page, 0);
	const trigger = page.getByRole('button', { name: 'New project', exact: true });
	await dialog.getByRole('textbox', { name: 'Project name' }).fill('Draft');
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(dialog).toHaveCount(0);
	await trigger.click();
	await expect(dialog.getByRole('textbox', { name: 'Project name' })).toHaveValue('');
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await trigger.click();
	await expect(dialog).toBeVisible();
	await page.mouse.click(10, 10);
	await expect(dialog).toHaveCount(0);
});

test('creating sends the chosen repository once and shows a refusal', async ({
	page,
	browserErrors,
	baseURL
}, testInfo) => {
	const { dialog } = await openDialog(page, 0);
	browserErrors.expectError({
		type: 'console',
		message: `Failed to load resource: the server responded with a status of ${denied.status} (${denied.text})`,
		source: new URL('/api/projects', baseURL).href,
		reason: denied.reason
	});
	const sent: unknown[] = [];
	let release = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/api/projects', async (route) => {
		if (route.request().method() !== 'POST') return route.fallback();
		sent.push(route.request().postDataJSON());
		await held;
		return route.fulfill({ status: denied.status, json: { error: 'repository-denied' } });
	});
	const create = dialog.getByRole('button', { name: 'Create project' });
	await dialog.getByRole('combobox', { name: 'Repository' }).selectOption('42');
	await expect(create).toBeDisabled();
	await dialog.getByRole('textbox', { name: 'Project name' }).fill('  Atlas sync  ');
	await create.click();
	await expect(create).toBeDisabled();
	release();
	await expect(dialog.getByRole('alert')).toHaveText('Choose a GitHub repository you administer.');
	await expect(create).toBeEnabled();
	expect(sent).toEqual([{ name: 'Atlas sync', repositoryId: 42 }]);
	await page.screenshot({ path: testInfo.outputPath('new-project-refused.png'), scale: 'css' });
});
