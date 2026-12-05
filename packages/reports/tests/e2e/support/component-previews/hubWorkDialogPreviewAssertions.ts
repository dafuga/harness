import { expect, type Locator } from '@playwright/test';
import { hubWorkDialogPreviewCases } from './hubWorkDialogPreviewCases';

const showDoneToggle = 'hub.component.planning-collaboration-hub-work-dialog-show-done-toggle';
const workItemRow = 'hub.component.shared-primitives-work-item-row';
const fills: Record<string, string> = {
	[showDoneToggle]: '--hx-color-surface-card',
	'hub.component.shared-primitives-done-filter-toggle': '--hx-color-surface-card',
	'hub.component.shared-primitives-due-time-badge': '--hx-color-primary-soft',
	[workItemRow]: '--hx-color-primary-soft'
};

export async function assertHubWorkDialogPreview(component: Locator, id: string) {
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
