import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DeviceRequestCard from '../../src/components/shared-primitives/native-approval/DeviceRequestCard.svelte';

type Props = Parameters<typeof render<typeof DeviceRequestCard>>[1]['props'];
const html = (props: Partial<Props> = {}) =>
	render(DeviceRequestCard, {
		props: {
			request: 'pending',
			device: '<b>x</b>',
			scope: 'the project “Atlas” only',
			email: 'ada@example.com',
			approve: () => {},
			refuse: () => {},
			...props
		}
	}).body;

test('an open request names the grant and warns before anything can be approved', () => {
	const page = html();
	expect(page).toContain('asks to open the project “Atlas” only as ada@example.com.');
	expect(page).toContain('Connect &lt;b>x&lt;/b>?');
	expect(page).not.toContain('<b>x</b>');
	expect(page).toContain('The device gave itself this name.');
	expect(page).toContain('Never type a code that someone sent you.');
	expect(page).toMatch(/<button[^>]*type="submit"[^>]*disabled[^>]*>Approve/);
	expect(html({ ready: true })).not.toMatch(/<button[^>]*type="submit"[^>]*disabled/);
});

test('inside a frame neither Approve nor Refuse is offered', () => {
	const page = html({ framed: true, ready: true });
	expect(page).toContain('Open this page in its own browser tab');
	expect(page).not.toContain('Approve</button>');
	expect(page).not.toContain('Refuse');
});
