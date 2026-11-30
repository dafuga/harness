// @harness-uid u_hlirowtest1
import { render } from 'svelte/server';
import { describe, expect, test, vi } from 'vitest';
import HubListItemRow from '$reports/components/projects-sessions/hub-home/HubListItemRow.svelte';
import {
	attributionLabel,
	formatClock,
	rowKeyAction,
	swipeReveals
} from '$reports/components/projects-sessions/hub-home/hubListItemRow';
import type { HubListItem } from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import type { HubListItemRowProps } from '$reports/components/projects-sessions/hub-home/hubListItemRow.types';

const OWNER = { kind: 'owner' as const, id: 'me', name: 'Daniel' };
const FAMILY = { kind: 'member' as const, id: 'family', name: 'Family' };
const ATLAS = { kind: 'agent' as const, id: 'atlas', name: 'Atlas' };

function item(overrides: Partial<HubListItem> = {}): HubListItem {
	return {
		id: 'i1',
		text: 'Olive oil',
		done: false,
		order: 0,
		createdAt: '2026-11-30T09:00:00Z',
		createdBy: OWNER,
		...overrides
	};
}

function row(props: { item: HubListItem } & Partial<HubListItemRowProps>): string {
	const base = { index: 0, totalActive: 3, onToggle: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() };
	return render(HubListItemRow, { props: { ...base, ...props } }).body;
}

describe('HubListItemRow markup', () => {
	test('item-row-rest-and-links renders a rest row with handle, checkbox and a real external link', () => {
		const body = row({ item: item({ text: 'Check https://example.com/menu' }) });
		expect(body).toContain(
			'<a href="https://example.com/menu" target="_blank" rel="noopener noreferrer"'
		);
		expect(body).toContain('role="checkbox"');
		expect(body).toContain('aria-checked="false"');
		expect(body).toContain('class="hl-grip"');
		expect(body).toContain('title="Drag to reorder, item 1 of 3"');
		expect(body).toContain('Check ');
	});

	test('item-row-agent-attribution-and-new shows Family added with New for an unseen agent item', () => {
		const body = row({
			item: item({ createdBy: FAMILY, createdAt: '2026-11-30T18:36:00Z', isNewForOwner: true })
		});
		expect(body).toContain('Family added · 18:36');
		expect(body).toContain('class="hl-new"');
		expect(body).toContain('>New<');
	});

	test('item-row-agent-attribution-and-new shows Atlas ticked and a struck-through done row', () => {
		const body = row({
			item: item({
				done: true,
				doneBy: ATLAS,
				doneAt: '2026-11-30T16:20:00Z',
				createdBy: OWNER
			})
		});
		expect(body).toContain('Atlas ticked · 16:20');
		expect(body).toContain('data-checked="true"');
		expect(body).toContain('aria-checked="true"');
		expect(body).not.toContain('class="hl-grip"');
	});
});

describe('HubListItemRow pending, drop and read-only states', () => {
	test('item-row-pending-done-drop-target-and-readonly shows Undo while pending done', () => {
		const body = row({ item: item(), pendingDone: true, onUndoTick: vi.fn() });
		expect(body).toContain('class="hl-undo"');
		expect(body).toContain('>Undo<');
		expect(body).toContain('aria-checked="true"');
		expect(body).toContain('data-pending-done="true"');
	});

	test('item-row-pending-done-drop-target-and-readonly marks a drop target with a landing line', () => {
		const body = row({ item: item(), isDropTarget: true });
		expect(body).toContain('data-drop-target="true"');
		expect(body).toContain('class="hl-item-drop-target"');
	});

	test('item-row-pending-done-drop-target-and-readonly disables controls when readOnly', () => {
		const body = row({ item: item(), readOnly: true });
		expect(body).toMatch(/class="hl-box"[^>]*disabled/);
		expect(body).toContain('data-read-only="true"');
		expect(body).not.toContain('class="hl-delete"');
		expect(body).toContain('data-disabled="true"');
		expect(body).not.toMatch(/draggable="true"/);
	});

	test('keeps long text wrapping and offers a delete button for keyboard and hover', () => {
		const body = row({
			item: item({ text: 'Order the cake for Saturday, lemon if they have it' })
		});
		expect(body).toContain('class="hl-delete"');
		expect(body).toContain(
			'aria-label="Delete Order the cake for Saturday, lemon if they have it"'
		);
	});
});

describe('hubListItemRow helpers', () => {
	test('formatClock reads Lisbon time and returns empty for missing input', () => {
		expect(formatClock('2026-11-30T16:20:00Z')).toBe('16:20');
		expect(formatClock('2026-07-01T16:20:00Z')).toBe('17:20');
		expect(formatClock(null)).toBe('');
		expect(formatClock('not a date')).toBe('');
	});

	test('attributionLabel names agents and members but not the owner', () => {
		expect(attributionLabel(item())).toBeNull();
		expect(attributionLabel(item({ createdBy: FAMILY, createdAt: '2026-11-30T18:36:00Z' }))).toBe(
			'Family added · 18:36'
		);
		expect(
			attributionLabel(item({ done: true, doneBy: ATLAS, doneAt: '2026-11-30T16:20:00Z' }))
		).toBe('Atlas ticked · 16:20');
	});

	test('rowKeyAction maps Alt+arrows, Delete and Enter only', () => {
		expect(rowKeyAction('ArrowUp', true)).toBe('up');
		expect(rowKeyAction('ArrowDown', true)).toBe('down');
		expect(rowKeyAction('ArrowUp', false)).toBeNull();
		expect(rowKeyAction('Delete', false)).toBe('delete');
		expect(rowKeyAction('Enter', false)).toBe('edit');
		expect(rowKeyAction('Delete', true)).toBeNull();
	});

	test('swipeReveals requires a leftward swipe of at least the reveal distance', () => {
		expect(swipeReveals(-56)).toBe(true);
		expect(swipeReveals(-40)).toBe(false);
		expect(swipeReveals(80)).toBe(false);
	});
});
