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
