import type { Locator } from '@playwright/test';
import { expect } from '../../../../../../test/support/browserTest';
import type { CatalogCheckContext } from './catalogChecks.types';
import { hubAddButtonIsOmitted, hubAddButtonUnits } from './hubWorkCases';

const showDoneSection = 'hub.component.planning-collaboration-hub-work-dialog-show-done-toggle';
const workItemRow = 'hub.component.shared-primitives-work-item-row';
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

export async function assertHubAdoptedParts({ component, unit, viewport }: CatalogCheckContext) {
	const label = labels[unit.id];
	if (label) await assertHubFill(component.getByText(label.text, { exact: true }), label.token);
	if (unit.id === showDoneSection)
		await expect(component.getByRole('button', { name: 'Show done', exact: true })).toBeVisible();
	if (unit.id === workItemRow) {
		await expect(
			component.getByText('Nudge real-call tests on staging', { exact: true })
		).toBeVisible();
		await expect(
			component.getByText('Nudge · Grok Bot · In progress', { exact: true })
		).toBeVisible();
	}
	if (!hubAddButtonUnits.has(unit.id)) return;

	const button = component.locator('[data-harness-component="add-button"]');
	await expect(button).toHaveText('New task');
	if (hubAddButtonIsOmitted(unit.id, viewport.width)) {
		await expect(button).toBeHidden();
		return;
	}
	await expect(component.getByRole('button', { name: 'New task', exact: true })).toBeVisible();
	await assertHubFill(button, '--hx-color-primary-fill');
}

export async function assertHubFill(control: Locator, token: string) {
	await expect(control).toBeVisible();
	const fill = await control.evaluate((node, colorToken) => {
		const probe = document.createElement('span');
		probe.style.backgroundColor = `var(${colorToken})`;
		node.append(probe);
		const paint = getComputedStyle(probe).backgroundColor;
		probe.remove();
		return paint;
	}, token);
	expect(fill).not.toBe('rgba(0, 0, 0, 0)');
	await expect(control).toHaveCSS('background-color', fill);
}
