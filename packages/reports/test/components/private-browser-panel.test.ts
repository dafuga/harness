import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PrivateBrowserPanel from '../../src/components/projects-sessions/hub-home/PrivateBrowserPanel.svelte';

const noop = () => {};

test('shows Use saved card beside Hand back only while in control, with no card digits', () => {
	const controlling = render(PrivateBrowserPanel, {
		props: {
			view: { state: 'controlling' },
			computerName: 'studio-box-2',
			left: 292_000,
			reloadable: false,
			canUseSavedCard: true,
			cardStatus: 'Approve on your iPhone',
			onTake: noop,
			onHandBack: noop,
			onUseSavedCard: noop,
			onReload: noop,
			onEnd: noop
		}
	}).body;
	expect(controlling).toContain('Hand back');
	expect(controlling).toContain('Use saved card');
	expect(controlling).toContain('Approve on your iPhone');
	expect(controlling).not.toContain('ending ');

	const watching = render(PrivateBrowserPanel, {
		props: {
			view: { state: 'watching' },
			computerName: 'studio-box-2',
			left: 0,
			reloadable: false,
			canUseSavedCard: true,
			onTake: noop,
			onHandBack: noop,
			onUseSavedCard: noop,
			onReload: noop,
			onEnd: noop
		}
	}).body;
	expect(watching).toContain('Take control');
	expect(watching).not.toContain('Use saved card');
});
