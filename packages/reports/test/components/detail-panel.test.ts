import { readFileSync } from 'node:fs';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import DetailPanel from '../../src/components/projects-sessions/hub-home/DetailPanel.svelte';
import {
	createPanelFocusController,
	DEFAULT_DETAIL_PANEL_EMPTY_MESSAGE,
	handlePanelEscape,
	resolveDetailPanelState,
	resolveEscapeAction,
	restorePanelFocus
} from '../../src/components/projects-sessions/hub-home/DetailPanel';
import type { DetailPanelKind } from '../../src/components/projects-sessions/hub-home/DetailPanel.types';

const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));
const panelSourcePath = new URL(
	'../../src/components/projects-sessions/hub-home/DetailPanel.svelte',
	import.meta.url
);

test('renders title, subtitle, header actions, body content, footer, and Back/Close controls', () => {
	const { body } = render(DetailPanel, {
		props: {
			title: 'Approve release candidate',
			subtitle: 'Harness · Important',
			kind: 'task',
			onBack: () => {},
			onClose: () => {},
			actions: snippet('<button type="button">Open chat</button>'),
			children: snippet('<p>Real task details loaded from Tracker.</p>'),
			footer: snippet('<button type="button">Reply</button>')
		}
	});

	expect(body).toContain('data-harness-component="detail-panel"');
	expect(body).toContain('data-panel-kind="task"');
	expect(body).toContain('Approve release candidate');
	expect(body).toContain('Harness · Important');
	expect(body).toContain('aria-label="Back"');
	expect(body).toContain('aria-label="Close"');
	expect(body).toContain('Open chat');
	expect(body).toContain('Real task details loaded from Tracker.');
	expect(body).toContain('Reply');
});

test('supports every Opus panel kind (task, plan, agent, request, part)', () => {
	const kinds: DetailPanelKind[] = ['task', 'plan', 'agent', 'request', 'part'];
	for (const kind of kinds) {
		const { body } = render(DetailPanel, {
			props: {
				title: `Opened ${kind}`,
				kind,
				onClose: () => {},
				children: snippet(`<p>Live ${kind} view</p>`)
			}
		});
		expect(body).toContain(`data-panel-kind="${kind}"`);
		expect(body).toContain(`Opened ${kind}`);
		expect(body).toContain(`Live ${kind} view`);
	}
});

test('renders nothing when open is false', () => {
	const { body } = render(DetailPanel, {
		props: {
			open: false,
			title: 'Hidden panel',
			children: snippet('<p>Should not render</p>')
		}
	});
	expect(body).not.toContain('detail-panel');
	expect(body).not.toContain('Hidden panel');
});

test('shows explicit empty or unavailable state and never sample work when data is missing', () => {
	const missingContent = render(DetailPanel, {
		props: {
			title: 'Missing task',
			onClose: () => {}
		}
	}).body;
	expect(missingContent).toContain('data-harness-component="detail-panel-empty"');
	expect(missingContent).toContain('role="status"');
	expect(missingContent).toContain(DEFAULT_DETAIL_PANEL_EMPTY_MESSAGE);

	const explicitUnavailable = render(DetailPanel, {
		props: {
			title: 'Offline part',
			unavailable: 'Part snapshot is unavailable right now.',
			children: snippet('<p>Stale content must stay hidden</p>')
		}
	}).body;
	expect(explicitUnavailable).toContain('Part snapshot is unavailable right now.');
	expect(explicitUnavailable).not.toContain('Stale content must stay hidden');
});

test('respects showBack override and custom accessible labels', () => {
	const hiddenBack = render(DetailPanel, {
		props: {
			title: 'Desktop side panel',
			showBack: false,
			closeLabel: 'Dismiss panel',
			onBack: () => {},
			onClose: () => {},
			children: snippet('<p>Content</p>')
		}
	}).body;
	expect(hiddenBack).not.toContain('aria-label="Back"');
	expect(hiddenBack).toContain('aria-label="Dismiss panel"');

	const customBack = render(DetailPanel, {
		props: {
			title: 'Phone detail',
			backLabel: 'Back to tasks',
			onBack: () => {},
			children: snippet('<p>Content</p>')
		}
	}).body;
	expect(customBack).toContain('aria-label="Back to tasks"');
	expect(customBack).not.toContain('aria-label="Close"');
});

test('declares desktop side panel, tablet width, phone full-screen sheet, and 44px touch targets', () => {
	const source = readFileSync(panelSourcePath, 'utf8');
	expect(source).toContain('width: min(36rem, 100%)');
	expect(source).toContain('@media (max-width: 900px)');
	expect(source).toContain('width: min(30rem, 100%)');
	expect(source).toContain('@media (max-width: 560px)');
	expect(source).toContain('position: fixed;');
	expect(source).toContain('inset: 0;');
	expect(source).toContain('min-width: var(--hx-space-44)');
	expect(source).toContain('min-height: var(--hx-space-44)');
	expect(source).toContain('event.defaultPrevented');
	expect(source).toContain("closest('dialog')");
});

test('resolveDetailPanelState normalizes defaults and flags', () => {
	const state = resolveDetailPanelState({
		title: '   ',
		hasContent: false,
		hasBackHandler: true,
		hasCloseHandler: false
	});
	expect(state).toEqual({
		heading: 'Details',
		showBackButton: true,
		showCloseButton: false,
		unavailableMessage: DEFAULT_DETAIL_PANEL_EMPTY_MESSAGE
	});
});

test('Escape prefers onClose over onBack, stops propagation, and falls back to onBack', () => {
	const onClose = vi.fn();
	const onBack = vi.fn();
	const preventDefault = vi.fn();
	const stopPropagation = vi.fn();
	const esc = { key: 'Escape', preventDefault, stopPropagation } as unknown as KeyboardEvent;

	expect(resolveEscapeAction(onClose, onBack)).toBe(onClose);
	expect(handlePanelEscape(esc, onClose, onBack)).toBe(true);
	expect(onClose).toHaveBeenCalledTimes(1);
	expect(onBack).not.toHaveBeenCalled();
	expect(preventDefault).toHaveBeenCalledTimes(1);
	expect(stopPropagation).toHaveBeenCalledTimes(1);

	expect(handlePanelEscape(esc, undefined, onBack)).toBe(true);
	expect(onBack).toHaveBeenCalledTimes(1);

	const enter = { key: 'Enter', preventDefault, stopPropagation } as unknown as KeyboardEvent;
	expect(handlePanelEscape(enter, onClose, onBack)).toBe(false);
	expect(handlePanelEscape(esc, undefined, undefined)).toBe(false);
});

test('focus controller focuses panel on open and restores focus on close, phone back, and unmount', () => {
	const triggerFocus = vi.fn();
	const panelFocus = vi.fn();
	const trigger = { isConnected: true, focus: triggerFocus } as unknown as HTMLElement;
	const panel = {
		contains: () => false,
		focus: panelFocus
	} as unknown as HTMLElement;

	const selectedId = 'task-42';
	const controller = createPanelFocusController();

	controller.sync(true, panel, trigger);
	expect(panelFocus).toHaveBeenCalledTimes(1);

	const onBack = () => {
		expect(selectedId).toBe('task-42');
	};
	onBack();
	expect(controller.release(trigger)).toBe(true);
	expect(triggerFocus).toHaveBeenCalledTimes(1);
	expect(selectedId).toBe('task-42');

	controller.sync(true, panel, trigger);
	controller.sync(false, panel, trigger);
	expect(triggerFocus).toHaveBeenCalledTimes(2);

	controller.sync(true, panel, trigger);
	expect(controller.cleanup(trigger)).toBe(true);
	expect(triggerFocus).toHaveBeenCalledTimes(3);

	const detached = { isConnected: false, focus: vi.fn() } as unknown as HTMLElement;
	expect(restorePanelFocus(detached)).toBe(false);
	expect(detached.focus).not.toHaveBeenCalled();
});
