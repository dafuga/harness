import type { CatalogCheckContext } from './catalogChecks.types';
import type { Locator } from '@playwright/test';
import { expect } from '../../../../../../test/support/browserTest';
import * as caseAssertions from './catalogCaseAssertions';
import { assertVideoCatalogState } from './videoCatalogChecks';

export async function assertCatalogControls({
	component,
	unit,
	variant,
	viewport
}: CatalogCheckContext) {
	if (unit.id === 'reports.component.shared-primitives-atoms-html-iframe')
		await checkOrderFrame(component);
	for (const field of await component
		.locator(':is(.hx-revision, .hc-controls) .has-display select')
		.all()) {
		await expect(field, 'The full revision remains available as a title').toHaveAttribute(
			'title',
			/\S/
		);
		await expect(field, 'Only the compact value is painted in a closed revision field').toHaveCSS(
			'color',
			'rgba(0, 0, 0, 0)'
		);
	}
	await caseAssertions.assertCatalogLayout(component, unit, viewport);
	await caseAssertions.assertCatalogDetails(component, unit.id, variant);
	await assertVideoCatalogState({ component, unit, variant });
	await assertDesktopChoices(component, unit.id);
	await assertTrackerChoices(component, unit.id);
	await assertHostedAccountMenu(component, unit.id, viewport.width);
	if (
		['remote-connection', 'remote-host-panel'].some(
			(name) => unit.id === `desktop.component.${name}`
		)
	)
		await expect(component.getByRole('list', { name: 'Connected devices' })).toContainText(
			'Ada’s iPhone'
		);
	if (unit.id === 'desktop.component.agent-controls' && !variant) {
		const provider = component
			.getByRole('group', { name: 'Agent', exact: true })
			.getByRole('button');
		await expect(provider).toHaveText('Codex');
		const colors = await provider.evaluate((node) => {
			const style = getComputedStyle(node);
			return { text: style.color, background: style.backgroundColor };
		});
		expect(colors.text, 'The provider label must remain readable').not.toBe(colors.background);
	}
	if (unit.id === 'desktop.component.relationships-panel')
		await expect(component.locator('.chip')).toHaveText(['Page', 'Layout']);
	if (unit.id === 'reports.component.provider-picker-cards' && !variant) {
		await expect(component.getByText('GPT 6.1', { exact: true })).toBeVisible();
		await expect(component.getByText('Claude Opus 5.5', { exact: true })).toBeVisible();
	}
	if (unit.id === 'reports.component.harness-explorer-page-card')
		await assertRecordedPageCard(component);
}

async function assertRecordedPageCard(component: Locator) {
	await expect(component.locator('article')).toHaveCSS('display', 'grid');
	await expect(component.locator('img')).toHaveCSS('object-fit', 'contain');
	await expect(component.locator('img')).toHaveAttribute('src', /synthetic-card-input\.svg$/);
	await expect(
		component.getByRole('link', { name: 'Open OrderCard', exact: true })
	).toHaveAttribute('title', /Synthetic preview input/);
}

async function assertHostedAccountMenu(component: Locator, id: string, width: number) {
	if (
		width > 560 ||
		!['hub.component.hosted-workspace', 'hub.page.projects-project-id-harness-path'].includes(id)
	)
		return;
	const menu = component.getByRole('button', { name: 'Menu', exact: true });
	await menu.click();
	const dialog = component.getByRole('dialog', { name: 'Menu' });
	await expect(dialog.getByRole('link', { name: 'Members', exact: true })).toBeVisible();
	await expect(dialog.getByRole('link', { name: 'Designs', exact: true })).toBeVisible();
	await component.page().keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(menu).toBeFocused();
}

async function assertTrackerChoices(component: Locator, id: string) {
	if (
		id !== 'desktop.component.development-tooling-tracker-inbox-tracker-inbox-choices' &&
		id !== 'reports.component.projects-sessions-hub-home-choice-list' &&
		id !== 'hub.component.projects-sessions-hub-home-choices'
	)
		return;
	const recommended = component.getByRole('button', { name: /Keep existing names/ });
	await expect(recommended).toBeEnabled();
	await expect(recommended).toHaveAttribute('data-recommended', 'true');
	await expect(recommended).toHaveCSS('text-align', 'left');
	await expect(component.getByRole('button', { name: /Use new names/ })).toBeEnabled();
}

async function assertDesktopChoices(component: Locator, id: string) {
	if (id === 'desktop.component.explorer-ui-entity-section-tabs') {
		await expect(component.getByRole('button', { name: 'States' })).toHaveAttribute(
			'aria-current',
			'page'
		);
		await expect(component.getByRole('button', { name: 'Conversation' })).toBeVisible();
	}
	if (id === 'desktop.component.shared-primitives-choice-row')
		await expect(component.getByRole('button', { name: /^Main/ })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
	if (id === 'desktop.component.shared-primitives-choice-rows') {
		const group = component.getByRole('group', { name: 'Branches' });
		await group.getByRole('button', { name: /^Main/ }).focus();
		await group.getByRole('button', { name: /^Main/ }).press('ArrowDown');
		await expect(group.getByRole('button', { name: /^Order history/ })).toBeFocused();
	}
}

async function checkOrderFrame(component: Locator) {
	const body = component.frameLocator('iframe').locator('body');
	await expect(body).toContainText('Order #1048');
	await expect(body).toHaveCSS('color-scheme', 'dark');
}
