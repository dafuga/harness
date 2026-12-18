import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAgentsPage, { example as agentsEx } from '../../../src/built/pages/HubAgentsPage.svelte';
import HubHomePage, { example as homeEx } from '../../../src/built/pages/HubHomePage.svelte';
import HubPlansPage, { example as plansEx } from '../../../src/built/pages/HubPlansPage.svelte';
import HubScheduledPage, {
	example as schedEx
} from '../../../src/built/pages/HubScheduledPage.svelte';
import HubSettingsPage, { example as setEx } from '../../../src/built/pages/HubSettingsPage.svelte';
import HubSignInGatePage, {
	example as gateEx
} from '../../../src/built/pages/HubSignInGatePage.svelte';
import HubVaultPage, { example as vaultEx } from '../../../src/built/pages/HubVaultPage.svelte';

test('Home, Agents, Plans, and Scheduled built pages render cleanly with empty and populated states', () => {
	expect(render(HubHomePage, { props: homeEx }).body).toContain('Open inbox');
	expect(render(HubAgentsPage, { props: agentsEx }).body).toContain('Open chat');
	expect(render(HubPlansPage, { props: plansEx }).body).toContain('Open steps');
	expect(render(HubScheduledPage, { props: schedEx }).body).toContain('Nightly verification sweep');
	expect(render(HubScheduledPage, { props: { runs: [] } }).body).toContain('No scheduled runs');
});

test('Settings (incl. Duet split toggle & Notifications), Vault, and Sign-in gate render cleanly', () => {
	const settings = render(HubSettingsPage, { props: setEx }).body;
	expect(settings).toContain('Split work and personal');
	expect(settings).toContain('role="switch"');
	expect(settings).toContain('Notifications');

	const vault = render(HubVaultPage, { props: vaultEx }).body;
	expect(vault).toContain('GitHub sign-in approval');
	expect(vault).toContain('Review');

	const gate = render(HubSignInGatePage, { props: gateEx }).body;
	expect(gate).toContain('Sign in with Google');
	expect((gate.match(/<h1/g) ?? []).length).toBe(1);
});
