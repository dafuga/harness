import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PartDetailGroups from '../../src/components/projects-sessions/hub-home/PartDetailGroups.svelte';
import { publishedGroups } from '../../src/lib/projects-sessions/hub-home/pageContracts';

test('lists every app and server factory of a page, then keeps layout and components', () => {
	const groups = publishedGroups('VaultPage');
	const { body } = render(PartDetailGroups, {
		props: { partId: 'VaultPage', groups, queued: 0, running: 0, onClose: () => {} }
	});
	for (const group of groups.filter((g) => g.id !== 'c'))
		for (const part of group.parts) expect(body).toContain(part.id);
	expect(body).toContain('Factories used');
	expect(body).toContain('Layout');
	expect(body).toContain('Components');
	expect(body).not.toContain('App factories');
});

test('leaves a page without factory contracts as it was', () => {
	const { body } = render(PartDetailGroups, {
		props: { partId: 'OtherPage', groups: [], queued: 0, running: 0, onClose: () => {} }
	});
	expect(body).not.toContain('Factories used');
});
