import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAgentsPage, { example as agentsEx } from '../../../src/built/pages/HubAgentsPage.svelte';
import HubHomePage, { example as homeEx } from '../../../src/built/pages/HubHomePage.svelte';
import HubSignInGatePage, {
	example as gateEx
} from '../../../src/built/pages/HubSignInGatePage.svelte';

test('Home and Agents built pages render cleanly', () => {
	expect(render(HubHomePage, { props: homeEx }).body).toContain('Open inbox');
	expect(render(HubAgentsPage, { props: agentsEx }).body).toContain('Open chat');
});

test('Sign-in gate renders cleanly', () => {
	const gate = render(HubSignInGatePage, { props: gateEx }).body;
	expect(gate).toContain('Sign in with Google');
	expect((gate.match(/<h1/g) ?? []).length).toBe(1);
});
