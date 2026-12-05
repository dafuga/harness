import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewDeviceAccessDialog, {
	example
} from '../../../src/components/accounts-access/NewDeviceAccessDialog.svelte';

test('Device Access renders the pending request only when open', () => {
	const closed = render(NewDeviceAccessDialog, { props: { ...example, open: false } });
	expect(closed.body).not.toContain('Personal account');
	const opened = render(NewDeviceAccessDialog, {
		props: { ...example, busy: true, error: 'Try again.' }
	});
	expect(opened.body).toContain('Give this new device access?');
	expect(opened.body).toContain('Personal account');
	expect(opened.body).toContain('23:58 from Lisbon, PT');
	expect(opened.body).toContain('aria-busy="true"');
	expect(opened.body).toContain('role="alert">Try again.');
});
