import { expect, test } from '../../../../test/support/browserTest';
import {
	captureDictation,
	expectDictatedText,
	mockDictation,
	startMockDictation
} from '../../../../test/support/dictationMock';
import { atlas, code, hostedFixture, invitation } from './hosted-fixture';

test('a project is created from a repository the server listed', async ({ page }, info) => {
	await mockDictation(page);
	const state = await hostedFixture(page);
	await page.goto('/projects');
	await expect(page.getByLabel('Repository', { exact: true })).toHaveCount(0);
	await page.getByRole('button', { name: 'New project', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'New project' });
	await dialog.getByLabel('Repository', { exact: true }).selectOption('42');
	const name = dialog.getByRole('textbox', { name: 'Project name', exact: true });
	await name.focus();
	await captureDictation(dialog, info.outputPath('project-dictation.png'));
	await startMockDictation(dialog);
	await expectDictatedText(name, 'Atlas', 'Atlas draft');
	await captureDictation(dialog, info.outputPath('project-listening.png'));
	expect(
		state.calls.find((call) => call.method === 'POST' && call.path === '/api/projects')
	).toBeUndefined();
	await name.fill('Atlas docs');
	await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
	await expect
		.poll(() => state.calls.find((call) => call.method === 'POST' && call.path === '/api/projects'))
		.toMatchObject({ body: { name: 'Atlas docs', repositoryId: 42 } });
	await expect(page.getByRole('spinbutton')).toHaveCount(0);
});

test('an owner invites by a link and a code that are shown apart, and no email is sent', async ({
	page
}) => {
	await mockDictation(page);
	const state = await hostedFixture(page);
	await page.goto(`/projects/${atlas}/members`);
	await expect(page.getByRole('heading', { name: 'Members of Atlas' })).toBeVisible();
	const people = page.getByRole('region', { name: 'People' });
	await expect(people.getByRole('listitem').filter({ hasText: 'Ben Example' })).toContainText(
		'commenter'
	);
	await expect(page.getByRole('textbox', { name: 'Email', exact: true })).toHaveCount(0);
	await page.getByRole('button', { name: 'Invite someone', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Invite someone' });
	await startMockDictation(dialog);
	await expectDictatedText(
		dialog.getByRole('textbox', { name: 'Email', exact: true }),
		'cara@example.invalid'
	);
	await dialog.getByRole('button', { name: 'Stop dictation' }).click();
	await page.getByLabel('Role', { exact: true }).selectOption('viewer');
	await page.getByRole('button', { name: 'Create invitation', exact: true }).click();
	const link = page.getByRole('textbox', { name: 'Invitation link', exact: true });
	const origin = new URL(page.url()).origin;
	await expect(link).toHaveValue(`${origin}/invite/${atlas}/${invitation}`);
	await expect(page.getByRole('textbox', { name: 'Invitation code', exact: true })).toHaveValue(
		code
	);
	await expect(link).not.toHaveValue(new RegExp(code));
	await expect(page.getByText(/Harness sends no email/)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Copy link', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Copy code', exact: true })).toBeVisible();
	const posted = state.calls.find((call) => call.path.endsWith('/invitations'));
	expect(posted).toMatchObject({
		method: 'POST',
		body: { email: 'cara@example.invalid', role: 'viewer' }
	});
	expect(page.url()).not.toContain(code);
});
