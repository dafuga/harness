import { afterAll, beforeAll, expect, test } from 'vitest';
import { chromium, type Browser } from '@playwright/test';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot,
	extractDesignSections,
	verifySharedComponentParents
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRunPrompts';
import { assertUiTargetFields } from '../src/commands/development-tooling/factory-command/factoryRunUiTargetFields';
import { stateFixtureIssues } from '../src/commands/development-tooling/factory-command/uiWiringStateFixtures';
import { populatedPartFixture } from '../src/commands/development-tooling/factory-command/factoryRunCallFactory';
import { uiPartMount } from '../src/commands/development-tooling/factory-command/factoryRunUiFixtureMount';
import { computeVisualFixtureSha256 } from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';
import { executeTestPartAndEyeReview } from '../output/built-factories/UIBuildFactory/steps/test-part-and-eye-review/test-part-and-eye-review';

let browser: Browser;

beforeAll(async () => {
	browser = await chromium.launch();
});

afterAll(async () => {
	await browser?.close();
});

const DESKTOP_DESIGN = `<div class="shell">
<header class="topbar">
  <div class="topbar-left">
    <a id="brand-logo" class="brand" href="#home" aria-label="Harness"></a>
    <div class="scope"><button id="scope-work" type="button">Work</button><button id="scope-personal" type="button">Personal</button></div>
  </div>
  <button id="account-btn" type="button" aria-label="Account"><span class="avatar">A</span><span class="acct-name">Account</span></button>
</header>
<div class="body-row">
  <nav class="sidebar" aria-label="Primary navigation">
    <button id="nav-home" class="nav-item is-active" aria-current="page">Home</button>
    <button id="nav-tasks" class="nav-item">Tasks</button>
    <button id="nav-reminders" class="nav-item">Reminders</button>
    <button id="nav-agents" class="nav-item">Agents</button>
    <button id="nav-projects" class="nav-item">Projects</button>
    <button id="nav-scheduled" class="nav-item">Scheduled</button>
    <button id="nav-plans" class="nav-item">Plans</button>
    <button id="nav-settings" class="nav-item">Settings</button>
    <button id="nav-vault" class="nav-item">Vault</button>
  </nav>
  <main class="content"><h1>Home</h1></main>
  <button id="chief-btn" class="chief-btn" type="button"><span>Chief of Staff</span></button>
</div></div>`;

const PHONE_DESIGN = `<div class="shell">
<header class="topbar">
  <div class="topbar-left">
    <a id="brand-logo" class="brand" href="#home" aria-label="Harness"></a>
    <div class="scope"><button id="scope-work" type="button">Work</button><button id="scope-personal" type="button">Personal</button></div>
  </div>
  <button id="account-btn" type="button" aria-label="Account"><span class="avatar">A</span></button>
</header>
<div class="body-row">
  <main class="content"><h1>Home</h1></main>
  <button id="chief-btn" class="chief-btn" type="button"><span>Chief</span></button>
</div>
<nav class="tabbar" aria-label="Primary tabs">
  <button id="nav-home" class="nav-item is-active" aria-current="page">Home</button>
  <button id="nav-tasks" class="nav-item">Tasks</button>
  <button id="nav-reminders" class="nav-item">Reminders</button>
  <button id="nav-agents" class="nav-item">Agents</button>
  <button id="nav-more" class="nav-item">More</button>
</nav></div>`;

const BROKEN_233854_HTML = `<style>
.shell{display:flex;flex-direction:column;height:100vh}
.sidebar{display:flex;flex-direction:column}
.tabbar{display:none}
@media (max-width:640px){.sidebar{display:none}.tabbar{display:grid}}
</style>
<div class="shell" data-part="HubPagesShell">
  <header class="topbar">
    <button id="scope-work" type="button">Work</button>
    <button id="scope-personal" type="button">Personal</button>
    <button id="account-btn" type="button" aria-label="Account"><span class="avatar">A</span><span class="acct-name">Sam Example</span></button>
  </header>
  <div class="body-row">
    <nav class="sidebar">
      <a href="/home">Home</a><a href="/tasks">Tasks</a><a href="/reminders">Reminders</a>
      <a href="/agents">Agents</a><a href="/projects">Projects</a><a href="/scheduled">Scheduled</a>
      <a href="/plans">Plans</a><a href="/settings">Settings</a><a href="/vault">Vault</a>
    </nav>
    <main class="content">Page content</main>
    <button id="chief-btn" type="button"><span>Chief of Staff</span></button>
  </div>
  <nav class="tabbar"><button id="nav-more" type="button">More</button></nav>
</div>`;

const FIXED_SHELL_HTML = `<style>
.shell{display:flex;flex-direction:column;height:100vh}
.sidebar{display:flex;flex-direction:column}
.tabbar{display:none}
.chief-short{display:none}
@media (max-width:640px){.sidebar{display:none}.tabbar{display:grid;grid-template-columns:repeat(5,1fr)}.chief-full{display:none}.chief-short{display:inline}}
</style>
<div class="shell" data-part="HubPagesShell">
  <header class="topbar">
    <button id="scope-work" type="button">Work</button>
    <button id="scope-personal" type="button">Personal</button>
    <button id="account-btn" type="button" aria-label="Account" style="display:inline-flex;gap:8px"><span class="avatar">S</span> <span class="acct-name">Sam Example</span></button>
  </header>
  <div class="body-row">
    <nav class="sidebar">
      <a href="/home" class="is-active" aria-current="page">Home</a><a href="/tasks">Tasks</a><a href="/reminders">Reminders</a>
      <a href="/agents">Agents</a><a href="/projects">Projects</a><a href="/scheduled">Scheduled</a>
      <a href="/plans">Plans</a><a href="/settings">Settings</a><a href="/vault">Vault</a>
    </nav>
    <main class="content">Page content</main>
    <button id="chief-btn" type="button"><span class="chief-full">Chief of Staff</span><span class="chief-short">Chief</span></button>
  </div>
  <nav class="tabbar">
    <a href="/home" class="is-active" aria-current="page">Home</a><a href="/tasks">Tasks</a>
    <a href="/reminders">Reminders</a><a href="/agents">Agents</a>
    <button id="nav-more" type="button">More</button>
  </nav>
</div>`;

const SANS_FONT_STYLE = '<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}</style>';

async function auditShell(html: string, designHtml: string, viewport: { width: number; height: number }) {
	const page = await browser.newPage();
	try {
		await page.setViewportSize(viewport);
		await page.setContent(SANS_FONT_STYLE + html, { waitUntil: 'load' });
		const snap = await collectRenderedDomSnapshot(page, 'HubPagesShell', true);
		const spec = { ...extractDesignSections(designHtml), componentKind: 'shell' as const, requireActiveNav: true };
		return auditRenderedDomIssues(snap, spec);
	} finally {
		await page.close();
	}
}

test('233854 HubPagesShell regression fails hard per-viewport eye checks on phone and desktop', async () => {
	const phoneIssues = await auditShell(BROKEN_233854_HTML, PHONE_DESIGN, { width: 390, height: 844 });
	expect(phoneIssues.some((i) => /navigation/i.test(i) && /Home/.test(i) && /Tasks/.test(i))).toBe(true);
	expect(phoneIssues.some((i) => /button/i.test(i) && /Chief/.test(i))).toBe(true);
	expect(phoneIssues.some((i) => /active/i.test(i))).toBe(true);

	const desktopIssues = await auditShell(BROKEN_233854_HTML, DESKTOP_DESIGN, { width: 1440, height: 900 });
	expect(desktopIssues.some((i) => /active/i.test(i))).toBe(true);

	expect(await auditShell(FIXED_SHELL_HTML, DESKTOP_DESIGN, { width: 1440, height: 900 })).toEqual([]);
	expect(await auditShell(FIXED_SHELL_HTML, DESKTOP_DESIGN, { width: 768, height: 1024 })).toEqual([]);
	expect(await auditShell(FIXED_SHELL_HTML, PHONE_DESIGN, { width: 390, height: 844 })).toEqual([]);
});

const SHELL_PATH = 'packages/reports/src/built/components/HubPagesShell.svelte';
const SHELL_PLAN = {
	target: 'HubPagesShell',
	kind: 'component' as const,
	issues: [] as string[],
	design: [
		{ viewport: 'desktop' as const, html: DESKTOP_DESIGN, css: '.shell{display:flex}' },
		{ viewport: 'phone' as const, html: PHONE_DESIGN, css: '.shell{display:flex}' }
	],
	bindings: [
		{ kind: 'field' as const, selector: '#account-btn .avatar', label: 'Account identity', component: SHELL_PATH, prop: 'accountIdentityNameAvatar', factory: 'ReadSession', step: 'read-session', port: 'request' },
		{ kind: 'field' as const, selector: '.scope', label: 'Scope', component: SHELL_PATH, prop: 'activeScopeWorkPersonal', factory: 'ui-local', step: 'activeScopeWorkPersonal', port: 'activeScopeWorkPersonal' },
		{ kind: 'route' as const, selector: '#brand-logo', label: 'Harness', component: SHELL_PATH, prop: 'harnessLogoHome', factory: 'route', step: '/home', port: 'navigate', route: '/home' },
		{ kind: 'route' as const, selector: '#nav-home', label: 'Home', component: SHELL_PATH, prop: 'home', factory: 'route', step: '/home', port: 'navigate', route: '/home' },
		{ kind: 'route' as const, selector: '#nav-tasks', label: 'Tasks', component: SHELL_PATH, prop: 'tasks', factory: 'route', step: '/tasks', port: 'navigate', route: '/tasks' },
		{ kind: 'route' as const, selector: '#nav-reminders', label: 'Reminders', component: SHELL_PATH, prop: 'reminders', factory: 'route', step: '/reminders', port: 'navigate', route: '/reminders' },
		{ kind: 'route' as const, selector: '#nav-agents', label: 'Agents', component: SHELL_PATH, prop: 'agents', factory: 'route', step: '/agents', port: 'navigate', route: '/agents' },
		{ kind: 'route' as const, selector: '#nav-projects', label: 'Projects', component: SHELL_PATH, prop: 'projects', factory: 'route', step: '/projects', port: 'navigate', route: '/projects' },
		{ kind: 'route' as const, selector: '#nav-scheduled', label: 'Scheduled', component: SHELL_PATH, prop: 'scheduled', factory: 'route', step: '/scheduled', port: 'navigate', route: '/scheduled' },
		{ kind: 'route' as const, selector: '#nav-plans', label: 'Plans', component: SHELL_PATH, prop: 'plans', factory: 'route', step: '/plans', port: 'navigate', route: '/plans' },
		{ kind: 'route' as const, selector: '#nav-settings', label: 'Settings', component: SHELL_PATH, prop: 'settings', factory: 'route', step: '/settings', port: 'navigate', route: '/settings' },
		{ kind: 'route' as const, selector: '#nav-vault', label: 'Vault', component: SHELL_PATH, prop: 'vault', factory: 'route', step: '/vault', port: 'navigate', route: '/vault' },
		{ kind: 'action' as const, selector: '#scope-work', label: 'Work', component: SHELL_PATH, prop: 'workScope', factory: 'SetScope', step: 'set-scope', port: 'request' },
		{ kind: 'action' as const, selector: '#scope-personal', label: 'Personal', component: SHELL_PATH, prop: 'personalScope', factory: 'SetScope', step: 'set-scope', port: 'request' },
		{ kind: 'action' as const, selector: '#account-btn', label: 'Account', component: SHELL_PATH, prop: 'account', factory: 'ui-local', step: 'account', port: 'account' },
		{ kind: 'action' as const, selector: '#chief-btn', label: 'Chief of Staff', component: SHELL_PATH, prop: 'chiefOfStaff', factory: 'ui-local', step: 'chiefOfStaff', port: 'chiefOfStaff' },
		{ kind: 'action' as const, selector: '#nav-more', label: 'More', component: SHELL_PATH, prop: 'morePhone', factory: 'ui-local', step: 'morePhone', port: 'morePhone' }
	],
	states: []
};

test('code-part rejects static literal in bound field selector and accepts responsive shell routes + local More state', () => {
	const hardcodedAvatarSource = `<script lang="ts">
import type { HubPagesShellProps } from './HubPagesShell.types';
let { children, pathname, workScope, personalScope, account, chiefOfStaff, morePhone, accountIdentityNameAvatar, activeScopeWorkPersonal }: HubPagesShellProps = $props();
</script>
<div class="shell" data-part="HubPagesShell">
  <header class="topbar">
    <a id="brand-logo" href="/home" aria-current={pathname === '/home' ? 'page' : undefined}>Harness</a>
    <div class="scope" data-field="activeScopeWorkPersonal">
      <button type="button" data-action="workScope" onclick={workScope} aria-pressed={activeScopeWorkPersonal !== 'personal'}>Work</button>
      <button type="button" data-action="personalScope" onclick={personalScope} aria-pressed={activeScopeWorkPersonal === 'personal'}>Personal</button>
    </div>
    <button id="account-btn" type="button" data-action="account" onclick={account}><span class="avatar">A</span><span data-field="accountIdentityNameAvatar">{accountIdentityNameAvatar}</span></button>
  </header>
  <nav class="sidebar">
    <a href="/home" aria-current={pathname === '/home' ? 'page' : undefined}>Home</a>
    <a href="/tasks" aria-current={pathname === '/tasks' ? 'page' : undefined}>Tasks</a>
    <a href="/reminders" aria-current={pathname === '/reminders' ? 'page' : undefined}>Reminders</a>
    <a href="/agents" aria-current={pathname === '/agents' ? 'page' : undefined}>Agents</a>
    <a href="/projects" aria-current={pathname === '/projects' ? 'page' : undefined}>Projects</a>
    <a href="/scheduled" aria-current={pathname === '/scheduled' ? 'page' : undefined}>Scheduled</a>
    <a href="/plans" aria-current={pathname === '/plans' ? 'page' : undefined}>Plans</a>
    <a href="/settings" aria-current={pathname === '/settings' ? 'page' : undefined}>Settings</a>
    <a href="/vault" aria-current={pathname === '/vault' ? 'page' : undefined}>Vault</a>
  </nav>
  <main class="content">{@render children?.()}</main>
  <button id="chief-btn" type="button" data-action="chiefOfStaff" onclick={chiefOfStaff}>Chief of Staff</button>
  <nav class="tabbar"><button id="nav-more" type="button" data-action="morePhone" onclick={morePhone}>More</button></nav>
</div>
<style>.shell{display:flex}</style>`;

	const badIssues = verifyUi(SHELL_PLAN as never, JSON.stringify({ files: [{ path: SHELL_PATH, content: hardcodedAvatarSource }] }));
	expect(badIssues.some((i) => /literal/i.test(i) && /accountIdentityNameAvatar/.test(i))).toBe(true);

	// Regression (Scheduled 000913): CSS class names on a bound container (e.g. class="ny-grid") must NOT be treated as static text!
	const listPath = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
	const listPlan = {
		target: 'Scheduled',
		kind: 'page' as const,
		issues: [] as string[],
		design: [],
		components: [],
		bindings: [
			{ kind: 'field' as const, selector: 'ul.ny-grid', label: 'Scheduled list', component: listPath, prop: 'scheduled', factory: 'ReadScheduled', step: 'read-scheduled', port: 'items' }
		],
		states: []
	};
	const listSrc = `<script lang="ts">import type { HubScheduledPageProps } from './HubScheduledPage.types'; let { scheduled = [] }: HubScheduledPageProps = $props();</script><main data-part="HubScheduledPage"><ul class="ny-grid" data-field="scheduled">{#each scheduled as row}<li>{row.name}</li>{/each}</ul></main>`;
	const listIssues = verifyUi(listPlan as never, JSON.stringify({ files: [{ path: listPath, content: listSrc }] }));
	expect(listIssues.some((i) => /literal/i.test(i) || /ny-grid/.test(i))).toBe(false);

	// Regression (Plans 000928): pure formatting/collection calls are allowed; fetch() is still refused with callee name.
	const fmtSrc = `<script lang="ts">import type { HubScheduledPageProps } from './HubScheduledPage.types'; let { scheduled = [] }: HubScheduledPageProps = $props();</script><main data-part="HubScheduledPage"><ul class="ny-grid" data-field="scheduled">{#each (Array.isArray(scheduled) ? scheduled.filter((item) => Boolean(item)) : []) as row}<li>{row.name.trim()} · {new Date(row.updatedAt).toLocaleDateString('en-US')}</li>{/each}</ul></main>`;
	const fmtIssues = verifyUi(listPlan as never, JSON.stringify({ files: [{ path: listPath, content: fmtSrc }] }));
	expect(fmtIssues.some((i) => /Hand-written glue/.test(i))).toBe(false);

	const fetchSrc = `<script lang="ts">import type { HubScheduledPageProps } from './HubScheduledPage.types'; let { scheduled = [] }: HubScheduledPageProps = $props();</script><main data-part="HubScheduledPage"><ul class="ny-grid" data-field="scheduled">{fetch('/api/scheduled')}{#each scheduled as row}<li>{row.name}</li>{/each}</ul></main>`;
	const fetchIssues = verifyUi(listPlan as never, JSON.stringify({ files: [{ path: listPath, content: fetchSrc }] }));
	expect(fetchIssues.some((i) => /Hand-written glue: CallExpression \(fetch\)/.test(i))).toBe(true);

	const fixedSource = `<script lang="ts">
import type { HubPagesShellProps } from './HubPagesShell.types';
let { children, pathname, workScope, personalScope, account, chiefOfStaff, morePhone, accountIdentityNameAvatar, activeScopeWorkPersonal }: HubPagesShellProps = $props();
let moreOpen = $state(false);
</script>
<div class="shell" data-part="HubPagesShell">
  <header class="topbar">
    <a id="brand-logo" href="/home" aria-current={pathname === '/home' || pathname === '/' ? 'page' : undefined}>Harness</a>
    <div class="scope" data-field="activeScopeWorkPersonal">
      <button type="button" data-action="workScope" onclick={workScope} aria-pressed={activeScopeWorkPersonal !== 'personal'}>Work</button>
      <button type="button" data-action="personalScope" onclick={personalScope} aria-pressed={activeScopeWorkPersonal === 'personal'}>Personal</button>
    </div>
    <button id="account-btn" type="button" data-action="account" onclick={account}><span class="avatar">{(accountIdentityNameAvatar || '').trim().slice(0, 1).toUpperCase() || '?'}</span><span data-field="accountIdentityNameAvatar">{accountIdentityNameAvatar}</span></button>
  </header>
  <nav class="sidebar">
    <a href="/home" class:is-active={pathname === '/home' || pathname === '/'} aria-current={pathname === '/home' || pathname === '/' ? 'page' : undefined}>Home</a>
    <a href="/tasks" class:is-active={pathname === '/tasks'} aria-current={pathname === '/tasks' ? 'page' : undefined}>Tasks</a>
    <a href="/reminders" class:is-active={pathname === '/reminders'} aria-current={pathname === '/reminders' ? 'page' : undefined}>Reminders</a>
    <a href="/agents" class:is-active={pathname === '/agents'} aria-current={pathname === '/agents' ? 'page' : undefined}>Agents</a>
    <a href="/projects" class:is-active={pathname === '/projects'} aria-current={pathname === '/projects' ? 'page' : undefined}>Projects</a>
    <a href="/scheduled" class:is-active={pathname === '/scheduled'} aria-current={pathname === '/scheduled' ? 'page' : undefined}>Scheduled</a>
    <a href="/plans" class:is-active={pathname === '/plans'} aria-current={pathname === '/plans' ? 'page' : undefined}>Plans</a>
    <a href="/settings" class:is-active={pathname === '/settings'} aria-current={pathname === '/settings' ? 'page' : undefined}>Settings</a>
    <a href="/vault" class:is-active={pathname === '/vault'} aria-current={pathname === '/vault' ? 'page' : undefined}>Vault</a>
  </nav>
  <main class="content">{@render children?.()}</main>
  <button id="chief-btn" type="button" data-action="chiefOfStaff" onclick={chiefOfStaff}><span class="chief-full">Chief of Staff</span><span class="chief-short">Chief</span></button>
  {#if moreOpen}
    <nav class="more-menu" aria-label="More pages">
      <a href="/projects">Projects</a><a href="/scheduled">Scheduled</a><a href="/plans">Plans</a><a href="/settings">Settings</a><a href="/vault">Vault</a>
    </nav>
  {/if}
  <nav class="tabbar">
    <a href="/home" class:is-active={pathname === '/home' || pathname === '/'} aria-current={pathname === '/home' || pathname === '/' ? 'page' : undefined}>Home</a>
    <a href="/tasks" class:is-active={pathname === '/tasks'} aria-current={pathname === '/tasks' ? 'page' : undefined}>Tasks</a>
    <a href="/reminders" class:is-active={pathname === '/reminders'} aria-current={pathname === '/reminders' ? 'page' : undefined}>Reminders</a>
    <a href="/agents" class:is-active={pathname === '/agents'} aria-current={pathname === '/agents' ? 'page' : undefined}>Agents</a>
    <button id="nav-more" type="button" data-action="morePhone" aria-expanded={moreOpen} onclick={() => { moreOpen = !moreOpen; morePhone?.(); }}>More</button>
  </nav>
</div>
<style>.shell{display:flex}</style>`;

	const goodCode = JSON.stringify({ files: [{ path: SHELL_PATH, content: fixedSource }] });
	expect(verifyUi(SHELL_PLAN as never, goodCode)).toEqual([]);
	expect(() =>
		assertUiTargetFields(
			[
				{
					path: SHELL_PATH,
					props: [
						{ name: 'children', type: 'Snippet', optional: true },
						{ name: 'pathname', type: 'string', optional: true },
						{ name: 'workScope', type: '() => void', optional: true },
						{ name: 'personalScope', type: '() => void', optional: true },
						{ name: 'account', type: '() => void', optional: true },
						{ name: 'chiefOfStaff', type: '() => void', optional: true },
						{ name: 'morePhone', type: '() => void', optional: true },
						{ name: 'accountIdentityNameAvatar', type: 'string', optional: true },
						{ name: 'activeScopeWorkPersonal', type: 'string', optional: true }
					]
				}
			],
			goodCode
		)
	).not.toThrow();
});

test('sample fixtures reject real personal names and default shell pathname to /home', async () => {
	const prevDisallowed = process.env.HARNESS_DISALLOWED_PERSON_NAMES;
	process.env.HARNESS_DISALLOWED_PERSON_NAMES = 'Jordan Owner';
	try {
		const planWithRealName = {
			bindings: [{ kind: 'field', component: SHELL_PATH, prop: 'accountIdentityNameAvatar' }],
			states: [
				{
					name: 'populated',
					when: 'loaded',
					shows: 'account',
					fixtureProps: { [SHELL_PATH]: { accountIdentityNameAvatar: 'Jordan Owner' } }
				}
			]
		};
		const fixtureIssues = stateFixtureIssues(planWithRealName);
		expect(fixtureIssues.some((i) => /Sam Example|real person/i.test(i))).toBe(true);

		const sanitized = populatedPartFixture(
			{ uiWiring: { states: planWithRealName.states } },
			'HubPagesShell',
			SHELL_PATH,
			'a'.repeat(64)
		);
		expect((sanitized?.visualFixture.props as Record<string, unknown>)?.accountIdentityNameAvatar).toBe('Sam Example');
	} finally {
		if (prevDisallowed === undefined) delete process.env.HARNESS_DISALLOWED_PERSON_NAMES;
		else process.env.HARNESS_DISALLOWED_PERSON_NAMES = prevDisallowed;
	}

	const planSha = 'b'.repeat(64);
	const designSha = 'c'.repeat(64);
	const props = { accountIdentityNameAvatar: 'Sam Example', activeScopeWorkPersonal: 'work' };
	const mounted = await uiPartMount(
		{
			part: 'HubPagesShell',
			target: SHELL_PATH,
			planSha256: planSha,
			state: 'populated',
			visualFixture: {
				planSha256: planSha,
				designBindingSha256: designSha,
				part: 'HubPagesShell',
				target: SHELL_PATH,
				state: 'populated',
				props,
				visualFixtureSha256: computeVisualFixtureSha256({
					planSha256: planSha,
					designBindingSha256: designSha,
					part: 'HubPagesShell',
					target: SHELL_PATH,
					state: 'populated',
					props
				})
			}
		},
		SHELL_PATH,
		`<script lang="ts">import type { HubPagesShellProps } from './HubPagesShell.types'; let { children, pathname, accountIdentityNameAvatar, activeScopeWorkPersonal }: HubPagesShellProps = $props();</script><div data-part="HubPagesShell">{pathname}</div>`,
		false,
		[
			{ name: 'children', type: 'Snippet', optional: true },
			{ name: 'pathname', type: 'string', optional: true },
			{ name: 'accountIdentityNameAvatar', type: 'string', optional: true },
			{ name: 'activeScopeWorkPersonal', type: 'string', optional: true }
		]
	);
	expect('mount' in mounted ? mounted.mount?.props.pathname : undefined).toBe('/home');
});

test('test-part-and-eye-review passes per-viewport design specs for desktop, tablet, and phone', async () => {
	let capturedFacts: Record<string, unknown> = {};
	await executeTestPartAndEyeReview(
		{
			'module-test-result': { ok: true, passed: true },
			'ui-part-code': '{"files":[{"path":"src/HubPagesShell.svelte","content":"<div/>"}]}',
			'judge-rows': [{ part: 'HubPagesShell', target: 'src/HubPagesShell.svelte' }],
			'approved-design': [
				{ viewport: 'desktop', html: DESKTOP_DESIGN },
				{ viewport: 'tablet', html: DESKTOP_DESIGN },
				{ viewport: 'phone', html: PHONE_DESIGN }
			]
		},
		{
			'part-tester': async () => ({ ok: true, passed: true }),
			model: async ({ facts }) => {
				capturedFacts = facts;
				return {
					'part-review-result': {
						ok: true,
						passed: true,
						results: [{ part: 'HubPagesShell', target: 'src/HubPagesShell.svelte', testerPassed: true, eyeReviewPassed: true }]
					}
				};
			}
		}
	);
	const byViewport = capturedFacts['design-by-viewport'] as Record<string, { navItems: string[]; buttons: string[] }>;
	expect(byViewport?.phone?.navItems).toEqual(['Home', 'Tasks', 'Reminders', 'Agents', 'More']);
	expect(byViewport?.phone?.buttons).toContain('Chief');
	expect(byViewport?.desktop?.navItems).toContain('Vault');
	expect(byViewport?.desktop?.buttons).toContain('Chief of Staff');
});

test('repairUiCode sends back both exact validation errors and previous generated source across 2 retries', async () => {
	const seenPrompts: string[] = [];
	const res = await repairUiCode(
		'BASE PROMPT',
		async (prompt) => {
			seenPrompts.push(prompt);
			const attempt = seenPrompts.length;
			return {
				output: { 'ui-part-code': `{"files":[{"path":"src/A.svelte","content":"v${attempt}"}]}` },
				issues:
					attempt === 1
						? ['Error on attempt 1', 'Second error on attempt 1']
						: attempt === 2
							? ['Error on attempt 2']
							: []
			};
		},
		2
	);
	expect(seenPrompts).toHaveLength(3);
	expect(res.issues).toEqual([]);
	expect(seenPrompts[1]).toContain('Error on attempt 1');
	expect(seenPrompts[1]).toContain('"content":"v1"');
	expect(seenPrompts[2]).toContain('Error on attempt 2');
	expect(seenPrompts[2]).toContain('"content":"v2"');
});

test('buildInstructions emits targeted anti-regression rules for Agents, NeedsYouAnswer, and Reminders', () => {
	const mkPlan = (target: string) => ({
		target,
		kind: 'page' as const,
		issues: [] as string[],
		design: [],
		bindings: [],
		states: []
	});
	expect(buildInstructions(mkPlan('Agents') as never, false)).toContain('agent.name');
	expect(buildInstructions(mkPlan('NeedsYouAnswer') as never, false)).toContain('options');
	expect(buildInstructions(mkPlan('Reminders') as never, false)).toContain('max-width: 100%');
});

test('eye checks fail when h1 left edge misaligns with first card (>2px) or phone top gap is excessive', async () => {
	const page = await browser.newPage();
	try {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.setContent(
			`<style>.wrap{padding:24px}.head{margin-left:120px}.ny-tile{width:240px;padding:16px;border:1px solid #ccc}</style>
			<main data-part="HubScheduledPage" class="wrap">
				<header class="head"><h1>Scheduled</h1></header>
				<article class="ny-tile"><h2>Daily check</h2></article>
			</main>`,
			{ waitUntil: 'load' }
		);
		const misSnap = await collectRenderedDomSnapshot(page, 'HubScheduledPage', false);
		const misIssues = auditRenderedDomIssues(misSnap);
		expect(misIssues.some((i) => /alignment|left/i.test(i))).toBe(true);

		await page.setViewportSize({ width: 390, height: 844 });
		await page.setContent(
			`<style>.wrap{padding:88px 16px 24px}.ny-tile{width:240px;padding:16px;border:1px solid #ccc}</style>
			<main data-part="HubAgentsPage" class="wrap">
				<h1>Agents</h1>
				<article class="ny-tile"><h2>Sam Example</h2></article>
			</main>`,
			{ waitUntil: 'load' }
		);
		const gapSnap = await collectRenderedDomSnapshot(page, 'HubAgentsPage', false);
		const gapIssues = auditRenderedDomIssues(gapSnap);
		expect(gapIssues.some((i) => /top spacing|phone/i.test(i))).toBe(true);
	} finally {
		await page.close();
	}
});

test('shared components reject auto margins and page max-width in code-part, and cards reject overlapping text', async () => {
	const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
	const headingPlan = {
		target: 'PageHeading',
		kind: 'component' as const,
		issues: [] as string[],
		design: [{ viewport: 'desktop' as const, html: '<header class="ny-head"><h1>Tasks</h1></header>', css: '.ny-head{width:100%}' }],
		bindings: [
			{ kind: 'field' as const, selector: 'h1#ny-title', label: 'Title', component: headingPath, prop: 'title', factory: 'ui-local', step: 'title', port: 'title' }
		],
		states: []
	};
	const badHeading = `<script lang="ts">import type { PageHeadingProps } from './PageHeading.types'; let { title = '' }: PageHeadingProps = $props();</script><header class="ny-head" data-part="PageHeading"><h1 id="ny-title" data-field="title">{title}</h1></header><style>.ny-head{max-width:1208px;margin:0 auto}</style>`;
	const badIssues = verifyUi(headingPlan as never, JSON.stringify({ files: [{ path: headingPath, content: badHeading }] }));
	expect(badIssues.some((i) => /auto margin|max-width|width:\s*100%/i.test(i))).toBe(true);

	const goodHeading = `<script lang="ts">import type { PageHeadingProps } from './PageHeading.types'; let { title = '' }: PageHeadingProps = $props();</script><header class="ny-head" data-part="PageHeading"><h1 id="ny-title" data-field="title">{title}</h1></header><style>.ny-head{width:100%;box-sizing:border-box}</style>`;
	expect(verifyUi(headingPlan as never, JSON.stringify({ files: [{ path: headingPath, content: goodHeading }] }))).toEqual([]);

	// Card text overlap check on phone (e.g. 'idle' overlapping 'Review plan')
	const page = await browser.newPage();
	try {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.setContent(
			`<style>.ny-tile{position:relative;width:320px;height:60px;padding:12px}.status{position:absolute;top:16px;left:16px}.title{position:absolute;top:16px;left:16px;margin:0}</style>
			<main data-part="HubAgentsPage">
				<h1>Agents</h1>
				<article class="ny-tile"><span class="status">idle</span><h2 class="title">Review plan</h2></article>
			</main>`,
			{ waitUntil: 'load' }
		);
		const snap = await collectRenderedDomSnapshot(page, 'HubAgentsPage', false);
		const issues = auditRenderedDomIssues(snap);
		expect(issues.some((i) => /overlap/i.test(i))).toBe(true);

		// 3-parent render check: PageHeading without width:100% fails flex-center and grid-center; with width:100% passes all 3
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.setContent(
			`<style>.ny-head{max-width:1208px;margin:0 auto}</style><header class="ny-head" data-part="PageHeading"><h1>Tasks</h1></header>`,
			{ waitUntil: 'load' }
		);
		const badParentIssues = await verifySharedComponentParents(page, 'PageHeading');
		expect(badParentIssues.some((i) => /flex-center/.test(i))).toBe(true);
		expect(badParentIssues.some((i) => /grid-center/.test(i))).toBe(true);

		await page.setContent(
			`<style>.ny-head{width:100%;box-sizing:border-box;margin:0}</style><header class="ny-head" data-part="PageHeading"><h1>Tasks</h1></header>`,
			{ waitUntil: 'load' }
		);
		expect(await verifySharedComponentParents(page, 'PageHeading')).toEqual([]);
	} finally {
		await page.close();
	}
});

test('page root rejects outer top padding/margin and vertical centering; populated checks require all options and Submit on NeedsYouAnswer', async () => {
	const page = await browser.newPage();
	try {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.setContent(
			`<style>.ny{padding-top:88px;display:flex;flex-direction:column;justify-content:center;min-height:800px}</style>
			<main data-part="HubAgentsPage" class="ny"><h1>Agents</h1><article class="ny-tile"><h2>Sam Example</h2></article></main>`,
			{ waitUntil: 'load' }
		);
		const badSnap = await collectRenderedDomSnapshot(page, 'HubAgentsPage', false);
		const badIssues = auditRenderedDomIssues(badSnap, { expectedSections: [], requireFlushRoot: true });
		expect(badIssues.some((i) => /outer top spacing|padding-top/i.test(i))).toBe(true);
		expect(badIssues.some((i) => /vertically centers/i.test(i))).toBe(true);

		await page.setContent(
			`${SANS_FONT_STYLE}<style>.ny{padding:0;margin:0;display:flex;flex-direction:column;justify-content:flex-start}h1{margin:0 0 20px}</style>
			<main data-part="HubAgentsPage" class="ny"><h1>Agents</h1><article class="ny-tile"><h2>Sam Example</h2></article></main>`,
			{ waitUntil: 'load' }
		);
		const goodSnap = await collectRenderedDomSnapshot(page, 'HubAgentsPage', false);
		expect(auditRenderedDomIssues(goodSnap, { expectedSections: [], requireFlushRoot: true })).toEqual([]);

		// Regression (Agents 234956): margin: auto 0 18px on heading inside flex column pushes h1 down on desktop
		await page.setContent(
			`<style>.ny{padding:0;margin:0;display:flex;flex-direction:column;min-height:600px}.head{margin:auto 0 18px}</style>
			<main data-part="HubAgentsPage" class="ny"><header class="head"><h1>Agents</h1></header><article class="ny-tile"><h2>Sam Example</h2></article></main>`,
			{ waitUntil: 'load' }
		);
		const autoMarginSnap = await collectRenderedDomSnapshot(page, 'HubAgentsPage', false);
		const autoMarginIssues = auditRenderedDomIssues(autoMarginSnap, { expectedSections: [], requireFlushRoot: true });
		expect(autoMarginIssues.some((i) => /too far below page root|margin-top: auto/i.test(i))).toBe(true);
	} finally {
		await page.close();
	}
});

test('contrast check fails buttons/pills below 4.5:1 (Scheduled 003729 dark brown) and passes >=4.5:1', async () => {
	const page = await browser.newPage();
	try {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.setContent(
			`<style>.ny{background:#f2efe3}.bad{color:#0d1a26;background:#6b4e00;border:0;padding:8px 16px;border-radius:999px}</style>
			<main data-part="HubScheduledPage" class="ny"><h1>Scheduled</h1><article class="ny-tile"><h2>Morning briefing</h2><button class="bad">Open chat</button></article></main>`,
			{ waitUntil: 'load' }
		);
		const badSnap = await collectRenderedDomSnapshot(page, 'HubScheduledPage', false);
		const badIssues = auditRenderedDomIssues(badSnap);
		expect(badIssues.some((i) => /contrast/i.test(i) && /Open chat/.test(i))).toBe(true);

		await page.setContent(
			`${SANS_FONT_STYLE}<style>.ny{background:#f2efe3}.good{color:#0d1a26;background:#f3c33b;border:0;padding:8px 16px;border-radius:999px}.pill{color:#506274;background:#ffffff;padding:4px 10px}</style>
			<main data-part="HubScheduledPage" class="ny"><h1>Scheduled</h1><span class="hx-pill pill">2</span><article class="ny-tile"><h2>Morning briefing</h2><button class="good">Open chat</button></article><article class="ny-tile"><h2>Weekly review</h2><button class="good">Open chat</button></article></main>`,
			{ waitUntil: 'load' }
		);
		const goodSnap = await collectRenderedDomSnapshot(page, 'HubScheduledPage', false);
		expect(auditRenderedDomIssues(goodSnap)).toEqual([]);
	} finally {
		await page.close();
	}
});

test('detail pages with back link and identity above h1 pass; excessive pre-h1 gap fails; eye review surfaces judge findings', async () => {
	const page = await browser.newPage();
	try {
		await page.setViewportSize({ width: 390, height: 844 });
		// NeedsYouAnswer-style detail page: back link (40px) + identity (40px) + small gaps = h1 at ~110px, first element at 0px -> PASS!
		await page.setContent(
			`${SANS_FONT_STYLE}<style>.ny{padding:0;margin:0;display:flex;flex-direction:column;gap:12px}.back{display:block;height:36px;line-height:36px}.id{display:block;height:36px;line-height:36px}h1{margin:0}</style>
			<main data-part="HubNeedsYouAnswerPage" class="ny">
				<a class="back" href="/needs-you">← Needs you</a>
				<div class="id">Harness</div>
				<h1>Layout choice</h1>
			</main>`,
			{ waitUntil: 'load' }
		);
		const okSnap = await collectRenderedDomSnapshot(page, 'HubNeedsYouAnswerPage', false);
		expect(auditRenderedDomIssues(okSnap, { expectedSections: [], requireFlushRoot: true })).toEqual([]);

		// Excessive 64px gap between identity and h1 -> FAIL!
		await page.setContent(
			`<style>.ny{padding:0;margin:0;display:flex;flex-direction:column}.back{display:block;height:32px}.id{display:block;height:32px;margin-bottom:64px}h1{margin:0}</style>
			<main data-part="HubNeedsYouAnswerPage" class="ny">
				<a class="back" href="/needs-you">← Needs you</a>
				<div class="id">Harness</div>
				<h1>Layout choice</h1>
			</main>`,
			{ waitUntil: 'load' }
		);
		const badGapSnap = await collectRenderedDomSnapshot(page, 'HubNeedsYouAnswerPage', false);
		expect(
			auditRenderedDomIssues(badGapSnap, { expectedSections: [], requireFlushRoot: true }).some((i) =>
				/vertical gap between elements above <h1>/i.test(i)
			)
		).toBe(true);
	} finally {
		await page.close();
	}

	await expect(
		executeTestPartAndEyeReview(
			{
				'module-test-result': { ok: true, passed: true },
				'ui-part-code': '{"files":[{"path":"src/A.svelte","content":"<div/>"}]}',
				'judge-rows': [{ part: 'A', target: 'src/A.svelte' }]
			},
			{
				'part-tester': async () => ({ ok: true, passed: true }),
				model: async () => ({
					'part-review-result': {
						ok: false,
						passed: false,
						visualFailures: ['Missing Submit button on phone'],
						results: [{ part: 'A', target: 'src/A.svelte', testerPassed: true, eyeReviewPassed: false }]
					}
				})
			}
		)
	).rejects.toThrow(/Eye review did not pass: Missing Submit button on phone/);
});
