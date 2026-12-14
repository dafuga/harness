import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const SHELL_PATH = 'packages/reports/src/built/components/HubPagesShell.svelte';

function minimalShellPlan(): UiWiringPlan {
	return {
		target: 'HubPagesShell',
		kind: 'component',
		model: 'gemini-4-hydrogen:medium',
		issues: [],
		design: [{ viewport: 'desktop', html: '<div class="shell-root"><button id="nav-more">More</button></div>', css: '.shell-root { display: flex; }' }],
		bindings: [
			{ kind: 'route', selector: 'a#nav-home', label: 'Home', component: SHELL_PATH, prop: 'home', route: '/', factory: 'route', step: '/' },
			{ kind: 'field', selector: '#account-btn .avatar', label: 'Account name', component: SHELL_PATH, prop: 'accountIdentityNameAvatar', factory: 'ui-local', step: 'accountIdentityNameAvatar', port: 'accountIdentityNameAvatar' },
			{ kind: 'action', selector: 'button#nav-more', label: 'More menu', component: SHELL_PATH, prop: 'morePhone', factory: 'ui-local', step: 'morePhone', port: 'morePhone' },
			{ kind: 'field', selector: '[data-sample-banner="true"]', label: 'Sample mode', component: SHELL_PATH, prop: 'sampleMode', factory: 'ui-local', step: 'sampleMode', port: 'sampleMode' },
			{ kind: 'field', selector: '[data-shell-notice="true"]', label: 'Sample notice', component: SHELL_PATH, prop: 'sampleNotice', factory: 'ui-local', step: 'sampleNotice', port: 'sampleNotice' },
			{ kind: 'action', selector: 'button[data-action="onDismissNotice"]', label: 'Dismiss notice', component: SHELL_PATH, prop: 'onDismissNotice', factory: 'ui-local', step: 'onDismissNotice', port: 'onDismissNotice' }
		],
		states: [
			{ name: 'populated', when: 'Shell mounted', shows: 'Nav and content', fixtureProps: { [SHELL_PATH]: { accountIdentityNameAvatar: 'Sam Example', sampleMode: false, sampleNotice: null } } },
			{
				name: 'phoneMenuEscapeCloses',
				when: 'User opens More menu on phone and presses Escape',
				shows: 'More menu closes and focus returns to #nav-more',
				fixtureProps: { [SHELL_PATH]: { accountIdentityNameAvatar: 'Sam Example', sampleMode: false, sampleNotice: null } },
				reach: { clicks: [{ selector: 'button#nav-more' }, { selector: '.more-sheet', press: 'Escape' }] }
			}
		]
	} as unknown as UiWiringPlan;
}

function buildShellCode(extraScript = '', moreSheetOnKeydown = 'onkeydown={handleMoreKeydown}'): string {
	return `<script lang="ts">
	import { page } from '$app/state';
	let {
		accountIdentityNameAvatar = 'Sam Example',
		sampleMode = false,
		sampleNotice = null,
		morePhone = () => {},
		onDismissNotice = () => {},
		pathname = '/',
		children
	}: {
		accountIdentityNameAvatar?: string;
		sampleMode?: boolean;
		sampleNotice?: string | null;
		morePhone?: () => void;
		onDismissNotice?: () => void;
		pathname?: string;
		children?: () => unknown;
	} = $props();

	let moreOpen = $state(false);
	let moreBtn: HTMLButtonElement | null = null;
	function routePathname() {
		try {
			return page.url.pathname;
		} catch {
			return undefined;
		}
	}
	const activePath = $derived.by(() => routePathname() ?? pathname);
	function handleMoreKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			moreOpen = false;
			moreBtn?.focus();
		}
	}
	${extraScript}
</script>
<div class="shell-root">
	<nav>
		<a id="nav-home" href="/" class:is-active={activePath === '/'}>Home</a>
	</nav>
	<div id="account-btn">
		<span class="avatar" data-field="accountIdentityNameAvatar">{String(accountIdentityNameAvatar ?? '').trim().split(/\\s+/).slice(0, 2).map((p) => p[0] ?? '').join('').toUpperCase()}</span>
	</div>
	<main>
		{#if sampleMode}<div data-sample-banner="true" data-field="sampleMode">{sampleMode ? 'Sample mode' : ''}</div>{/if}
		{#if sampleNotice}
			<div data-shell-notice="true" data-field="sampleNotice">
				<span>{sampleNotice}</span>
				<button type="button" data-action="onDismissNotice" onclick={onDismissNotice}>Close</button>
			</div>
		{/if}
		{@render children?.()}
	</main>
	<button id="nav-more" type="button" bind:this={moreBtn} data-action="morePhone" onclick={() => { moreOpen = !moreOpen; morePhone(); }}>More</button>
	{#if moreOpen}
		<div class="more-sheet" role="dialog" tabindex="-1" ${moreSheetOnKeydown}>More menu</div>
	{/if}
</div>
<style>.shell-root { display: flex; min-height: 100vh; }</style>`;
}

describe('HubPagesShell narrow Escape + bind:this focus return rule (c42 #4)', () => {
	it('accepts one bind:this ref and one Escape handler closing More and returning focus to #nav-more', () => {
		const plan = minimalShellPlan();
		const issues = verifyUi(plan, JSON.stringify({ files: [{ path: SHELL_PATH, content: buildShellCode() }] }));
		expect(issues).toEqual([]);
	});

	it('refuses a second Escape handler, a second bind:this ref, non-Escape handlers, and fetch/window in shell', () => {
		const plan = minimalShellPlan();

		const twoHandlers = verifyUi(
			plan,
			JSON.stringify({
				files: [
					{
						path: SHELL_PATH,
						content: buildShellCode(`function handleSecond(e: KeyboardEvent) { if (e.key === 'Escape') { moreOpen = false; } }`)
					}
				]
			})
		);
		expect(twoHandlers.some((i) => i.includes('at most one Escape handler'))).toBe(true);

		const twoRefs = verifyUi(
			plan,
			JSON.stringify({
				files: [{ path: SHELL_PATH, content: buildShellCode(`let secondBtn: HTMLButtonElement | null = null;`) }]
			})
		);
		expect(twoRefs.some((i) => i.includes('at most one bind:this ref'))).toBe(true);

		const enterKey = verifyUi(
			plan,
			JSON.stringify({
				files: [
					{
						path: SHELL_PATH,
						content: buildShellCode().replace("e.key === 'Escape'", "e.key === 'Enter'")
					}
				]
			})
		);
		expect(enterKey.some((i) => i.includes('unsupported <script> statement'))).toBe(true);

		const badFetch = verifyUi(
			plan,
			JSON.stringify({
				files: [
					{
						path: SHELL_PATH,
						content: buildShellCode().replace('moreBtn?.focus();', "fetch('/api/leak');")
					}
				]
			})
		);
		expect(badFetch.some((i) => i.includes('unsupported <script> statement'))).toBe(true);
	});

	it('validates the real HubPagesShell pin when present on disk', () => {
		const pinPath = join(process.cwd(), 'output/ember/opus/pins/HubPagesShell.input.json');
		if (!existsSync(pinPath)) return;
		const pin = JSON.parse(readFileSync(pinPath, 'utf8'));
		const w = { ...pin.approvedPlan.uiWiring, issues: [] };
		const fullShell = buildShellCode()
			.replace(
				'<a id="nav-home" href="/" class:is-active={activePath === \'/\'}',
				`<a id="brand-logo" class="brand" href="/home" data-route="harnessLogoHome">Harness</a>
		<div class="scope" data-field="activeScopeWorkPersonal">
			<button id="scope-work" class="scope-btn" type="button" data-action="workScope" onclick={workScope}>Work</button>
			<button id="scope-personal" class="scope-btn" type="button" data-action="personalScope" onclick={personalScope}>Personal</button>
		</div>
		<a id="nav-home" class="nav-item" href="/home" data-route="home" class:is-active={activePath === '/home'}>Home</a>
		<a id="nav-agents" class="nav-item" href="/agents" data-route="agents">Agents</a>
		<a id="nav-tasks" class="nav-item" href="/tasks" data-route="tasks">Tasks</a>
		<a id="nav-plans" class="nav-item" href="/plans" data-route="plans">Plans</a>
		<a id="nav-projects" class="nav-item" href="/projects" data-route="projects">Projects</a>
		<a id="nav-reminders" class="nav-item" href="/reminders" data-route="reminders">Reminders</a>
		<a id="nav-scheduled" class="nav-item" href="/scheduled" data-route="scheduled">Scheduled</a>
		<a id="nav-vault" class="nav-item" href="/vault" data-route="vault">Vault</a>
		<a id="nav-settings" class="nav-item" href="/settings" data-route="settings">Settings</a>
		<button id="account-btn" class="acct-btn" type="button" data-action="account" onclick={account}>Account</button>
		<button id="chief-btn" class="chief-btn" type="button" data-action="chiefOfStaff" onclick={chiefOfStaff}>Chief</button>
		<span`
			)
			.replace(
				"accountIdentityNameAvatar = 'Sam Example',",
				"accountIdentityNameAvatar = 'Sam Example', activeScopeWorkPersonal = 'work', account = () => {}, chiefOfStaff = () => {}, personalScope = () => {}, workScope = () => {},"
			)
			.replace(
				'accountIdentityNameAvatar?: string;',
				'accountIdentityNameAvatar?: string; activeScopeWorkPersonal?: string; account?: () => void; chiefOfStaff?: () => void; personalScope?: () => void; workScope?: () => void;'
			);
		const issues = verifyUi(w, JSON.stringify({ files: [{ path: SHELL_PATH, content: fullShell }] }));
		// No script or Escape/bind:this issues on the real HubPagesShell pin
		expect(issues.filter((i) => /unsupported <script>|at most one|handleMoreKeydown|moreBtn|onkeydown/i.test(i))).toEqual([]);
	});
});
