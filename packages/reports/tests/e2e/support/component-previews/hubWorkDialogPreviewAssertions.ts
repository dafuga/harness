import { expect, type Locator } from '@playwright/test';
import { hubWorkDialogPreviewCases, hubWorkDialogPreviewRows } from './hubWorkDialogPreviewCases';

const showDoneToggle = 'hub.component.planning-collaboration-hub-work-dialog-show-done-toggle';
const taskList = 'hub.component.planning-collaboration-hub-work-dialog-task-list';
const workItemList = 'hub.component.shared-primitives-work-item-list';
const workItemRow = 'hub.component.shared-primitives-work-item-row';
const fills: Record<string, string> = {
	[showDoneToggle]: '--hx-color-surface-card',
	'hub.component.shared-primitives-done-filter-toggle': '--hx-color-surface-card',
	'hub.component.shared-primitives-due-time-badge': '--hx-color-primary-soft',
	[workItemRow]: '--hx-color-primary-soft'
};

export async function assertHubWorkDialogPreview(
	component: Locator,
	id: string,
	variant: string,
	mobile: boolean
) {
	if (id === workItemList) return assertWorkItemList(component, variant);
	if (id === taskList) {
		await assertWorkItemList(component, variant);
		const firstRow = component.locator('[data-harness-component="work-item-row"]').first();
		await expect(firstRow).toHaveCSS('border-top-width', mobile ? '1px' : '0px');
		return;
	}
	const props = hubWorkDialogPreviewCases[id];
	if (!props) return;
	const label = component.getByText(String(props.text ?? props.due), { exact: true });
	await expect(label).toBeVisible();
	await expect(label).toHaveCSS('background-color', await tokenFill(label, fills[id]));
	if (id === showDoneToggle)
		await expect(component.getByRole('button', { name: 'Show done', exact: true })).toBeVisible();
	if (id === workItemRow) {
		await expect(component.getByText(String(props.title), { exact: true })).toBeVisible();
		await expect(component.getByText(String(props.meta), { exact: true })).toBeVisible();
	}
}

const dueFills = {
	overdue: '--hx-color-chip-need',
	soon: '--hx-color-primary-soft',
	later: '--hx-color-chip-grey'
};

async function assertWorkItemList(component: Locator, variant: string) {
	const rows = hubWorkDialogPreviewRows(variant);
	const items = component.getByRole('listitem');
	await expect(items).toHaveCount(rows.length);
	for (const [index, row] of rows.entries()) {
		const item = items.nth(index);
		await expect(item.getByText(row.title, { exact: true })).toBeVisible();
		await expect(item.getByText(row.meta, { exact: true })).toBeVisible();
		const badge = item.getByText(row.due, { exact: true });
		await expect(badge).toBeVisible();
		await expect(badge).toHaveCSS('background-color', await tokenFill(badge, dueFills[row.tone]));
	}
}

async function tokenFill(label: Locator, token: string) {
	const fill = await label.evaluate((node, property) => {
		const probe = document.createElement('span');
		probe.style.backgroundColor = `var(${property})`;
		node.append(probe);
		const color = getComputedStyle(probe).backgroundColor;
		probe.remove();
		return color;
	}, token);
	expect(fill).not.toBe('rgba(0, 0, 0, 0)');
	return fill;
}
