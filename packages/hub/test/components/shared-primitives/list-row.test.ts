import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import ListRow from '$reports/components/projects-sessions/hub-home/ListRow.svelte';
test('row actions are separate from open and limited to two', () => {
	const { body } = render(ListRow, {
		props: {
			title: 'Read & review',
			quietLine: 'Tomorrow',
			open: () => {},
			buttons: [{ label: 'Snooze' }, { label: 'Done' }, { label: 'Third' }],
			buttonTapped: () => {}
		}
	});
	expect(body).toContain('Read &amp; review');
	expect(body).toContain('Tomorrow');
	expect(body.match(/<button/g)).toHaveLength(3);
	expect(body).not.toContain('Third');
	expect(body.indexOf('</button>')).toBeLessThan(body.indexOf('Snooze'));
});

test('inline mode uses span container for phrasing contexts and hides actions when title is empty', () => {
	const { body } = render(ListRow, {
		props: {
			inline: true,
			title: '',
			quietLine: 'Offline',
			open: () => {},
			buttons: [{ label: 'Connect' }],
			buttonTapped: () => {}
		}
	});
	expect(body).toContain('<span class="li stackp" data-harness-component="list-row">');
	expect(body).toContain('<strong data-field="title">Unavailable</strong>');
	expect(body).toContain('Offline');
	expect(body).not.toContain('<button');
});

test('meta and actions slots keep the title button separate with requested popup attributes', () => {
	const { body } = render(ListRow, {
		props: {
			title: 'Book room',
			dotColor: 'warn',
			open: () => {},
			openPopup: 'dialog',
			openClass: 'custom-title',
			meta: createRawSnippet(() => ({ render: () => '<span class="chip">Due now</span>' })),
			actions: createRawSnippet(() => ({ render: () => '<button type="button">Done</button>' }))
		}
	});
	expect(body).toContain('data-field="dotColor"');
	expect(body).toContain('class="t custom-title"');
	expect(body).toContain('aria-haspopup="dialog"');
	expect(body).toContain('<span class="chip">Due now</span>');
	expect(body.match(/<button\b/g)).toHaveLength(2);
	expect(body.indexOf('</button>')).toBeLessThan(body.indexOf('Due now'));
});
