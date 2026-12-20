import * as chat from '../../src/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
import { expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import { native, openOwnerChat, sharedProps, view } from './hub-personal-workspace.fixture';

test.each([
	['native Home', 'home', native, false],
	['web Tasks override', 'tasks', undefined, true],
	['native Tasks override', 'tasks', native, true],
	['original Tasks board', 'tasks', undefined, false],
	['native Tasks board', 'tasks', native, false]
] as const)('shows one owner draft dialog on %s', (_, initialPage, device, override) => {
	const context = vi.spyOn(chat, 'homeCosChat').mockReturnValue(openOwnerChat());
	try {
		const tasks = createRawSnippet(() => ({ render: () => '<p>Custom tasks</p>' }));
		const { body } = render(HubPersonalWorkspace, {
			props: {
				...sharedProps,
				personal: null,
				view: { ...view, native: device },
				initialPage,
				pageOverrides: override ? { tasks } : undefined
			}
		});
		const dialogs = body.match(/<dialog\b[\s\S]*?<\/dialog>/g) ?? [];
		const owner = dialogs.filter((dialog) => dialog.includes('owner@example.test'));
		expect(owner).toHaveLength(1);
		expect(owner[0]).toContain('Chief of Staff');
		expect(owner[0]).toContain('review@example.test');
		expect(owner[0]).toContain('Review the revised agenda');
	} finally {
		context.mockRestore();
	}
});
