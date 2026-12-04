import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../../../../test/support/browserTest';
import type { CatalogCheckContext } from './catalogChecks.types';
import { hubAddButtonIsOmitted, hubAddButtonUnits } from './hubWorkCases';

const showDoneSection = 'hub.component.planning-collaboration-hub-work-dialog-show-done-toggle';
const workItemRow = 'hub.component.shared-primitives-work-item-row';
const cardFrame = 'hub.component.shared-primitives-card-frame';
const historyEntryRow = 'hub.component.shared-primitives-history-entry-row';

const expectedText: Record<string, string[]> = {
	[workItemRow]: ['Nudge real-call tests on staging', 'Nudge · Grok Bot · In progress'],
	[cardFrame]: ['Child content'],
	[historyEntryRow]: ['14:05', 'Check the importer on staging asked a question'],
	'hub.component.shared-primitives-label-value-pair': ['14:05', 'You asked for this task in chat'],
	'hub.component.shared-primitives-project-header-card': ['Harness', '8 open', '1 needs you']
};
const labels: Record<string, { text: string; token: string }> = {
	[showDoneSection]: { text: 'Show done', token: '--hx-color-surface-card' },
	[workItemRow]: { text: 'in 25m', token: '--hx-color-primary-soft' },
	'hub.component.shared-primitives-done-filter-toggle': {
		text: 'Show done',
		token: '--hx-color-surface-card'
	},
	'hub.component.shared-primitives-due-time-badge': {
		text: 'in 25m',
		token: '--hx-color-primary-soft'
	},
	'hub.component.shared-primitives-duplicate-count-tag': {
		text: '2 duplicates merged',
		token: '--hx-color-info-soft'
	}
};

export async function assertHubAdoptedParts({
	page,
	component,
	unit,
	viewport
}: CatalogCheckContext) {
	const label = labels[unit.id];
	if (label) await assertHubFill(component.getByText(label.text, { exact: true }), label.token);
	if (unit.id === showDoneSection)
		await expect(component.getByRole('button', { name: 'Show done', exact: true })).toBeVisible();
	for (const text of expectedText[unit.id] ?? [])
		await expect(component.getByText(text, { exact: true })).toBeVisible();
	if (unit.id === cardFrame)
		await assertHubFill(component.locator('.card-frame'), '--hx-color-surface');
	if (unit.id === historyEntryRow) await expect(component.getByRole('listitem')).toHaveCount(3);
	if (unit.id === 'hub.component.shared-primitives-section-heading')
		await expect(component.getByRole('heading', { name: 'Your decision · 2' })).toBeVisible();
	if (!hubAddButtonUnits.has(unit.id)) return;

	const button = component.locator('[data-harness-component="add-button"]');
	await expect(button).toHaveText('New task');
	if (hubAddButtonIsOmitted(unit.id, viewport.width)) {
		await expect(button).toBeHidden();
		return;
	}
	await expect(component.getByRole('button', { name: 'New task', exact: true })).toBeVisible();
	await assertHubFill(button, '--hx-color-primary-fill');
	await assertAddButtonInk(page, button);
}

export async function assertHubFill(control: Locator, token: string) {
	await assertHubPaint(control, token, 'background-color');
}

async function assertAddButtonInk(page: Page, button: Locator) {
	await assertHubPaint(button, '--hx-color-primary-contrast', 'color');
	const root = page.locator('html');
	const previous = await root.evaluate((element) => {
		const theme = element.getAttribute('data-theme');
		element.setAttribute('data-theme', 'light');
		return theme;
	});
	try {
		await assertHubPaint(button, '--hx-color-text', 'color');
	} finally {
		await root.evaluate((element, theme) => {
			if (theme === null) element.removeAttribute('data-theme');
			else element.setAttribute('data-theme', theme);
		}, previous);
	}
}

async function assertHubPaint(
	control: Locator,
	token: string,
	property: 'background-color' | 'color'
) {
	await expect(control).toBeVisible();
	const paint = await control.evaluate(
		(node, { token, property }) => {
			const probe = document.createElement('span');
			probe.style.setProperty(property, `var(${token})`);
			node.append(probe);
			const paint = getComputedStyle(probe).getPropertyValue(property);
			probe.remove();
			return paint;
		},
		{ token, property }
	);
	expect(paint).not.toBe('rgba(0, 0, 0, 0)');
	await expect(control).toHaveCSS(property, paint);
}
