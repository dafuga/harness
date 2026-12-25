import { expect, type Page } from '../../../../test/support/browserTest';
import { reminder } from './hub-catalog-fixture';
export async function openPlatforms(page: Page) {
	const tabs = page.getByRole('group', { name: 'Project sections' });
	await tabs.getByRole('button', { name: 'Platforms' }).click();
	const area = page.locator('[data-part="PlatformsPage"]');
	await expect(area.locator('[data-part="PlatformCard"]')).toHaveCount(6);
	return area;
}
async function enterPlatforms(page: Page) {
	const area = await openPlatforms(page);
	const counts = page.locator('.page-contracts summary');
	await expect(counts).toContainText('34 components · 11 app factories · 20 server factories');
	await expect(page.locator('.proj-summary')).toHaveText('Harness runs on 5 platforms');
	await expect(area.getByRole('button', { name: '13 pages on iOS', exact: true })).toBeVisible();
	await expect(
		area.getByRole('button', { name: '49 components on Web', exact: true })
	).toBeVisible();
	await expect(area.getByRole('heading', { name: 'Platforms', exact: true })).toBeVisible();
	return area;
}
export async function checkPlatforms(page: Page) {
	const area = page.locator('[data-part="PlatformsPage"]');
	const tabs = page.getByRole('group', { name: 'Project sections' });
	const counts = page.locator('.page-contracts summary');
	await area.getByRole('button', { name: '4 adapters on iOS' }).click();
	await area.getByRole('button', { name: 'Only here' }).click();
	await area.getByText('iPhone Vault', { exact: true }).click();
	const sheet = page.getByRole('dialog', { name: 'iPhone Vault' });
	const badges = sheet.locator('[data-part="PlatformBadges"]');
	await expect(badges).toContainText('Only here');
	await badges.getByRole('button', { name: 'iOS', exact: true }).click();
	await expect(sheet).toHaveCount(0);
	await tabs.getByRole('button', { name: 'Pages', exact: true }).click();
	await expect(counts).toContainText('35 components · 14 app factories · 23 server factories');
}

export async function enter(page: Page, slug: string) {
	if (slug === 'platforms') return enterPlatforms(page);
	if (slug === 'app') {
		await page.goto('/?page=projects');
		await page.getByRole('button', { name: 'Harness · Shared', exact: true }).click();
		await page.locator('[data-action="open-app"]').click();
		return page.locator('[data-part="AppPage"]');
	}
	if (slug === 'prototype') {
		const group = page.getByRole('button', { name: /Home and navigation/ });
		if ((await group.getAttribute('aria-expanded')) === 'false') await group.click();
		await page.getByText('Home Page', { exact: true }).click();
		await page
			.getByRole('dialog', { name: 'Home Page' })
			.getByRole('button', { name: 'Open prototype' })
			.click();
		return page.locator('[data-harness-component="prototype-canvas"] img');
	}
	if (slug === 'signin') {
		await page.goto('/');
		return page
			.getByRole('main', { name: 'Sign in to Harness' })
			.getByRole('button', { name: 'Sign in with Google' });
	}
	// Load from the top after a modal so restored focus cannot scroll the next capture.
	if (['home', 'plans', 'settings'].includes(slug)) await page.goto('/?page=' + slug);
	else {
		const button = page.locator(
			slug === 'vault'
				? 'nav button[data-action="vault"]:visible'
				: 'nav button[data-page="' + slug + '"]:visible'
		);
		if (!(await button.count()))
			await page
				.getByRole('navigation', { name: 'Main tabs' })
				.getByText('More', { exact: true })
				.click();
		await button.click();
		if (slug === 'vault') return page.getByRole('region', { name: 'Vault requests' });
	}
	return contentMarker(page, slug);
}
async function contentMarker(page: Page, slug: string) {
	const shell = page.locator('.hs-shell[data-page="' + slug + '"]');
	await expect(shell).toBeVisible({ timeout: 30000 });
	const content = shell.locator('.hs-content');
	if (slug === 'computers') return content.getByText('work-mac', { exact: true }).first();
	if (slug === 'projects') return content.getByRole('button', { name: /Home and navigation/ });
	if (slug === 'reminders') return content.getByText(reminder.title, { exact: true });
	if (slug === 'home')
		return content
			.getByRole('region', { name: 'Next reminders' })
			.getByText(reminder.title, { exact: true });
	if (slug === 'tasks')
		return content.locator('[data-harness-component="tasks-page"] .col:visible').first();
	if (slug === 'agents' || slug === 'plans')
		return content.locator('[data-harness-component="' + slug.slice(0, -1) + '-card"]').first();
	return content.locator('[data-harness-component="' + slug + '-page"]');
}
