import { join } from 'node:path';
import { expect, type Locator, type Page } from '../../../../test/support/browserTest';
import { actor, project, projectionFixture } from '../../test/support/projectionFixture';
import { hostedFixture } from './hosted-fixture';

/** Use the production project controller and collaboration API over test-local storage. */
export async function membersFixture(page: Page) {
	const { api, controller } = projectionFixture();
	await hostedFixture(page, { actor });
	await page.route(`**/api/projects/${project.id}**`, async (route) => {
		const sent = route.request();
		const response = await controller.handle(
			new Request(sent.url(), {
				method: sent.method(),
				headers: sent.headers(),
				body: sent.postData()
			})
		);
		await route.fulfill({
			status: response.status,
			headers: Object.fromEntries(response.headers),
			body: await response.text()
		});
	});
	await api.createInvitation(actor, {
		projectId: project.id,
		email: 'pending@example.invalid',
		role: 'viewer'
	});
	return `/projects/${project.id}/members`;
}

export async function captureMembers(page: Page, viewport: string) {
	const artifacts = process.env.HEADLESS_RUN_ARTIFACTS;
	if (artifacts) {
		await page.evaluate(() => document.fonts.ready);
		await page.screenshot({ path: join(artifacts, `members-pending-${viewport}.png`) });
	}
}

export async function inviteNewMember(page: Page, opened: Locator, people: Locator) {
	await opened.getByRole('textbox', { name: 'Email', exact: true }).fill('new@example.invalid');
	await opened.getByRole('button', { name: 'Create invitation', exact: true }).click();
	await expect(opened.getByRole('textbox', { name: 'Invitation link', exact: true })).toBeVisible();
	await page.keyboard.press('Escape');
	const row = people.getByRole('listitem').filter({ hasText: 'new@example.invalid' });
	await expect(row.getByText('Pending', { exact: true })).toBeVisible();
}
