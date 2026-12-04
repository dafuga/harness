import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAboutDownload, {
	example
} from '../../../src/components/planning-collaboration/HubAboutDownload.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubAboutDownload shows the Download section from the design example', () => {
	const { body } = render(HubAboutDownload, { props: example });
	expect(visibleText(body)).toBe(
		'DOWNLOAD Get Harness on your Mac The desktop app opens your projects, runs loops with your coding agents and keeps shared projects in sync with this Hub. Mac app coming soon iPhone app · Coming soon The Mac build is being prepared and will be posted here.'
	);
});

test('HubAboutDownload shows whatever text it is given', () => {
	const { body } = render(HubAboutDownload, {
		props: {
			eyebrow: 'GET IT',
			heading: 'Install on your Mac',
			intro: 'A shorter intro.',
			macLabel: 'Mac app soon',
			iphoneStatus: 'iPhone app · Soon',
			closingNote: 'The build is on its way.'
		}
	});
	expect(visibleText(body)).toBe(
		'GET IT Install on your Mac A shorter intro. Mac app soon iPhone app · Soon The build is on its way.'
	);
});
