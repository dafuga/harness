import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TrackerInboxSyncStatusLine from '../../../src/components/planning-collaboration/TrackerInboxSyncStatusLine.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TrackerInboxSyncStatusLine shows its design', () => {
	const first = render(TrackerInboxSyncStatusLine, { props: { syncedText: 'Synced 3 min ago' } });
	expect(visibleText(first.body)).toBe('Synced 3 min ago');

	const second = render(TrackerInboxSyncStatusLine, { props: { syncedText: 'Synced 12 min ago' } });
	expect(visibleText(second.body)).toBe('Synced 12 min ago');
});
