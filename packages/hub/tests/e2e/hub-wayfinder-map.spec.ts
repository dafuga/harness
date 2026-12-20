import { test, expect, type Page, type Locator } from '../../../../test/support/browserTest';
import manifest from '../../../../specification/scenarios/hub-home.json' with { type: 'json' };
import { hubHomeFixture } from './hub-home-fixture';

const issues = 'https://github.com/example/atlas/issues/';
const revision = 'a'.repeat(64);
const approvedRevision = 'b'.repeat(64);
const ticket = {
	id: 22,
	title: 'Choose a format',
	body: 'Which file type?',
	url: issues + 22,
	assignees: ['Ada'],
	state: 'open'
};

async function openMap(page: Page, invalid = false) {
	const { snapshot } = await hubHomeFixture(page, 'default');
	const plan = snapshot.plans[0];
	plan.project = 'Atlas';
	const path = '/api/maps/' + encodeURIComponent(plan.id);
	const data = {
		task: plan.id,
		project: plan.project,
		id: 21,
		title: 'MOCK · Export reports',
		url: issues + 21,
		destination: 'Download a report',
		decisions: 'Include totals',
		openQuestions: 'Which format?',
		tickets: [{ ...ticket }],
		revision,
		approved: false,
		canWrite: true,
		stale: false,
		fetchedAt: '2026-12-20T01:00:00Z'
	};
	const writes: unknown[] = [];
	await page.route('**/api/maps/**', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		if (request.method() === 'GET' && url.pathname === path) return route.fulfill({ json: data });
		const approval = url.pathname === path + '/approve';
		writes.push([request.method(), url.pathname, request.postDataJSON()]);
		if (!invalid && approval) Object.assign(data, { approved: true, revision: approvedRevision });
		if (!invalid && !approval) data.tickets[0].state = 'closed';
		const issue = approval ? 21 : 22;
		const target = invalid ? 99 : issue;
		return route.fulfill({
			json: { receipt: { issue, closed: !approval, url: issues + target + '#issuecomment-123' } }
		});
	});
	await page.goto('/');
	const phone = page.getByRole('navigation', { name: 'Main tabs' });
	const desktop = page.getByRole('navigation', { name: 'Pages' });
	await expect(phone.or(desktop)).toBeVisible({ timeout: 30000 });
	if (await phone.isVisible()) await phone.getByText('More', { exact: true }).click();
	await page.getByRole('button', { name: 'Plans', exact: true }).click({ timeout: 10000 });
	await page
		.getByRole('region', { name: 'Plans' })
		.getByRole('button', { name: plan.title })
		.click({ timeout: 10000 });
	const map = page.getByRole('region', { name: 'Wayfinder map' });
	await expect(map.getByRole('link', { name: /MOCK/ })).toHaveAttribute('href', data.url);
	return { map, data, writes, path };
}

async function capture(map: Locator, name: string) {
	await map.evaluate(async (node) => {
		await document.fonts.ready;
		await Promise.all(
			Array.from((node.closest('dialog') ?? node).querySelectorAll('img'), async (image) => {
				await image.decode();
				if (!image.complete || !image.naturalWidth || !image.naturalHeight)
					throw new Error('Image unavailable');
			})
		);
		node.scrollIntoView({ block: 'center' });
	});
	await expect(map).toBeInViewport();
	await map
		.page()
		.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' });
}

test.setTimeout(90000);
for (const viewport of manifest.viewports.filter((v) => v.id !== 'wide')) {
	test('MOCK Wayfinder confirmed actions ' + viewport.id, async ({ page }) => {
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		const { map, writes, path } = await openMap(page);
		await expect(map).toContainText('Download a report');
		await expect(map).toContainText('Include totals');
		await expect(map).toContainText('Which format?');
		await map.getByText('Approve map').click();
		await expect(map).toContainText('Post approval on GitHub for map #21?');
		await map.getByText('Cancel').click();
		await map.getByText('Approve map').click();
		expect(writes).toEqual([]);
		await capture(map, 'approve');
		await map.getByText('Confirm approval').click();
		await expect(map.getByText('Map approved')).toBeVisible();
		await expect(map.getByRole('link', { name: /Approved map #21/ })).toHaveAttribute(
			'href',
			issues + '21#issuecomment-123'
		);
		await map.getByText('Answer #22').click();
		await expect(map).toContainText('Which file type?');
		const confirm = map.getByText('Answer and close ticket');
		await expect(confirm).toBeDisabled();
		await map.getByRole('textbox', { name: 'Answer for ticket #22' }).fill('  Use CSV.  ');
		await expect(confirm).toBeEnabled();
		expect(writes).toEqual([['POST', path + '/approve', { confirmed: true, revision }]]);
		await capture(map, 'answer');
		await confirm.click();
		await expect(map.getByRole('link', { name: /Answered and closed ticket #22/ })).toHaveAttribute(
			'href',
			issues + '22#issuecomment-123'
		);
		await expect(map.getByRole('link', { name: /Choose a format.*closed/ })).toBeVisible();
		await expect(map.getByText('Answer #22')).toHaveCount(0);
		expect(writes.slice(1)).toEqual([
			[
				'POST',
				path + '/tickets/22/answer',
				{ confirmed: true, revision: approvedRevision, close: true, answer: 'Use CSV.' }
			]
		]);
		await capture(map, 'closed');
	});
}

test('MOCK Wayfinder rejects a receipt for another issue', async ({ page }) => {
	const { map, writes } = await openMap(page, true);
	await map.getByText('Approve map').click();
	await map.getByText('Confirm approval').click();
	await expect(map.getByRole('alert')).toContainText('Action unconfirmed');
	await expect(map.getByText('Confirm approval')).toBeDisabled();
	await expect(map.getByText(/View receipt|Map approved/)).toHaveCount(0);
	expect(writes).toHaveLength(1);
});

test('MOCK Wayfinder cannot claim closure with another ticket’s receipt', async ({ page }) => {
	const { map, writes } = await openMap(page, true);
	await map.getByText('Answer #22').click();
	await map.getByRole('textbox').fill('Use CSV.');
	const confirm = map.getByText('Answer and close ticket');
	await confirm.click();
	await expect(map.getByRole('alert')).toContainText('Action unconfirmed');
	await expect(confirm).toBeDisabled();
	await expect(map.getByText(/View receipt|Answered and closed/)).toHaveCount(0);
	expect(writes).toHaveLength(1);
});

test('MOCK Wayfinder removes actions on permission loss or stale data', async ({ page }) => {
	const { map, writes, data } = await openMap(page);
	const actions = map.getByRole('button', { name: /Approve map|Answer #22/ });
	await expect(actions).toHaveCount(2);
	data.canWrite = false;
	await map.getByText('Refresh map').click();
	await expect(map.getByText('Read only', { exact: true })).toBeVisible();
	await expect(actions).toHaveCount(0);
	data.canWrite = true;
	data.stale = true;
	await map.getByText('Refresh map').click();
	await expect(map.getByText('GitHub unavailable · Read only')).toBeVisible();
	await expect(actions).toHaveCount(0);
	expect(writes).toEqual([]);
});
