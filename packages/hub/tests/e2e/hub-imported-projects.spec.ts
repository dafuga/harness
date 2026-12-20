import { createHash } from 'node:crypto';
import { expect, test } from '../../../../test/support/browserTest';
import { hubHomeFixture } from './hub-home-fixture';

const html = '<!doctype html><button onclick="this.textContent=\'Playing\'">Play</button>';
const revision = createHash('sha256').update(html).digest('hex');
const project = { project: 'elan', name: 'Élan', revision };
for (const width of [390, 768, 1440]) {
	test(
		'private prototype runs inside the initial plan and reads back a comment at ' + width,
		async ({ page }) => {
			await page.setViewportSize({ width, height: 880 });
			await hubHomeFixture(page, 'default');
			const messages: {
				id: string;
				threadId: string;
				revision: string;
				text: string;
				at: string;
			}[] = [];
			await page.route('**/api/prototypes/imports*', async (route) => {
				const req = route.request();
				if (req.method() === 'POST') {
					const body = req.postDataJSON();
					expect(body).toMatchObject({
						action: 'comment',
						project: 'elan',
						revision,
						text: 'More space'
					});
					messages.push({
						id: body.requestId,
						threadId: body.requestId,
						revision,
						text: body.text,
						at: new Date().toISOString()
					});
					return route.fulfill({ json: { ok: true } });
				}
				return route.fulfill({
					json: new URL(req.url()).search ? { ...project, html, messages } : { projects: [project] }
				});
			});
			await page.goto('/');
			await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
			const tabs = page.getByRole('navigation', { name: 'Main tabs' });
			if (await tabs.isVisible()) await tabs.getByText('More', { exact: true }).click();
			await page
				.getByRole('navigation')
				.getByRole('button', { name: /^Projects/ })
				.click();
			await page
				.getByRole('group', { name: 'Choose a project' })
				.getByRole('button', { name: 'Élan' })
				.click();
			await page
				.getByRole('region', { name: 'Élan · Initial plan' })
				.getByRole('button', { name: 'Prototype' })
				.click();
			const dialog = page.getByRole('dialog', { name: 'Élan' });
			const frame = dialog.locator('iframe');
			await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
			const play = frame.contentFrame().getByRole('button');
			await play.click();
			await expect(play).toHaveText('Playing');
			await dialog.getByRole('button', { name: /^Comments,/ }).click();
			await dialog.getByRole('textbox', { name: 'Comment on this part' }).fill('More space');
			await dialog.getByRole('button', { name: 'Send comment' }).click();
			await expect(dialog.getByText('More space', { exact: true })).toBeVisible();
			expect(messages).toHaveLength(1);
			await expect(play).toHaveText('Playing');
		}
	);
}
