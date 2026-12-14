import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { privacyIssuesInPlan, privacyIssuesInText } from '../src/commands/development-tooling/factory-command/uiWiringPrivacyCheck';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRunPrompts';
import { hubPagesShellSlotMap, hubPagesShellStates } from '../src/commands/development-tooling/factory-command/uiWiringShellStates';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = process.cwd();

describe('dynamic privacy check and HubPagesShell v13 plan/topbarActions support', () => {
	it('refuses git user.name, user.email, derived handle name, non-example emails, and home paths without hardcoding real identities', () => {
		const opts = {
			gitUserName: 'jdoe',
			gitUserEmail: 'patricksample99@gmail.com',
			homeDir: '/Users/patricksample'
		};
		expect(privacyIssuesInText('Author: jdoe', 'sample', opts).some((i) => i.includes('git user.name'))).toBe(true);
		expect(privacyIssuesInText('Contact patricksample99@gmail.com', 'sample', opts).some((i) => i.includes('git user.email'))).toBe(true);
		expect(privacyIssuesInText('Signed in as Patrick Sample', 'sample', opts).some((i) => i.includes('personal name matching local user identity'))).toBe(true);
		expect(privacyIssuesInText('See /Users/patricksample/repo/file.ts', 'sample', opts).some((i) => i.includes('home directory path'))).toBe(true);
		expect(privacyIssuesInText('Send to someone@company.io', 'sample', opts).some((i) => i.includes('non-example email domain'))).toBe(true);

		expect(privacyIssuesInText('Signed in as Sam Example (sam@example.com) in packages/hub/src/app.ts', 'sample', opts)).toEqual([]);

		// Verify HubPagesShell handle-account samples.json and new pin are clean
		const samplesPath = join(ROOT, 'output/built-factories/HubPagesShellFactory/steps/handle-account/samples.json');
		if (existsSync(samplesPath)) {
			expect(privacyIssuesInText(readFileSync(samplesPath, 'utf8'), 'samples.json', { root: ROOT })).toEqual([]);
		}
		const pinPath = join(ROOT, 'output/ember/opus/pins/HubPagesShell.input.json');
		if (existsSync(pinPath)) {
			const pin = JSON.parse(readFileSync(pinPath, 'utf8'));
			expect(privacyIssuesInPlan(pin.approvedPlan?.uiWiring, { root: ROOT })).toEqual([]);
		}
	});

	it('defines v13 HubPagesShell states (notApplicable for unbacked states, real sample-mode states, Escape closes phone menu, topbarActions slot)', () => {
		const states = hubPagesShellStates();
		for (const na of ['loading', 'empty', 'error', 'disabled', 'offline', 'pending approval']) {
			const entry = states.find((s) => s.name === na);
			expect(entry?.notApplicable).toBeTruthy();
		}
		for (const active of [
			'populated',
			'personalActive',
			'projectsActive',
			'phoneMenuOpen',
			'phoneMenuEscapeCloses',
			'noticeShown',
			'noticeReplaced',
			'noticeDismissed',
			'live'
		]) {
			const entry = states.find((s) => s.name === active);
			expect(entry && !entry.notApplicable).toBe(true);
		}
		const dismissed = states.find((s) => s.name === 'noticeDismissed');
		expect(dismissed?.reach?.expectClosedAfter).toEqual(['[data-shell-notice="true"]']);
		const live = states.find((s) => s.name === 'live');
		expect(live?.fixtureProps?.['packages/reports/src/built/components/HubPagesShell.svelte']?.sampleMode).toBe(false);
		const esc = states.find((s) => s.name === 'phoneMenuEscapeCloses');
		expect(esc?.reach?.expectClosedAfter).toEqual(['nav.more-menu']);
		expect(esc?.reach?.expectFocusedAfter).toBe('button#nav-more.nav-item');

		const slotMap = hubPagesShellSlotMap();
		expect(slotMap.slots.some((s) => s.source === 'topbarActions' && s.optional === true)).toBe(true);
		expect(slotMap.slots.some((s) => s.source === 'sampleMode' && s.optional === true)).toBe(true);
		expect(slotMap.slots.some((s) => s.source === 'sampleNotice' && s.optional === true)).toBe(true);
	});

	it('allows optional topbarActions snippet render on HubPagesShell while still refusing arbitrary RenderTag calls', () => {
		const shellPath = 'packages/reports/src/built/components/HubPagesShell.svelte';
		const plan = {
			version: 1 as const,
			target: 'HubPagesShell',
			kind: 'component' as const,
			inventory: [],
			bindings: [
				{
					kind: 'field' as const,
					label: 'Account',
					selector: 'button#account-btn',
					component: shellPath,
					prop: 'accountIdentityNameAvatar',
					factory: 'ReadAccount',
					step: 'read',
					port: 'out',
					module: shellPath,
					moduleSha256: null,
					definitionSha256: null
				},
				{
					kind: 'field' as const,
					label: 'Scope',
					selector: 'div.scope',
					component: shellPath,
					prop: 'activeScopeWorkPersonal',
					factory: 'ui-local',
					step: 'scope',
					port: 'out',
					module: shellPath,
					moduleSha256: null,
					definitionSha256: null
				},
				{
					kind: 'route' as const,
					label: 'Home',
					selector: 'a[href="/home"]',
					component: shellPath,
					prop: 'home',
					factory: 'route',
					step: '/home',
					port: 'navigate',
					route: '/home',
					module: shellPath,
					moduleSha256: null,
					definitionSha256: null
				}
			],
			components: [
				{ component: shellPath, actions: [], fields: ['accountIdentityNameAvatar -> ReadAccount.read'], missingFactories: [] }
			],
			states: [{ name: 'populated', when: 'Loaded', shows: 'Shell' }],
			issues: []
		};

		const prompt = buildInstructions(plan, false);
		expect(prompt).toContain('Top-bar actions slot (`topbarActions`, typed in `./HubPagesShell.types.ts`');
		expect(prompt).toContain('{@render topbarActions?.()}');
		expect(prompt).toContain('Pressing `Escape` while `moreOpen` is true MUST close the menu');
		expect(prompt).toContain('do NOT include a "Needs you" link yet');

		const goodShell = `<script lang="ts">
import type { HubPagesShellProps } from './HubPagesShell.types';
let { children, topbarActions, pathname = '/home', accountIdentityNameAvatar = '', activeScopeWorkPersonal = 'work' }: HubPagesShellProps = $props();
</script>
<div class="shell">
  <header>
    <div class="scope" data-field="activeScopeWorkPersonal">
      <span id="scope-work" aria-pressed={activeScopeWorkPersonal !== 'personal'}>Work</span>
      <span id="scope-personal" aria-pressed={activeScopeWorkPersonal === 'personal'}>Personal</span>
    </div>
    <div class="topbar-actions">{@render topbarActions?.()}</div>
    <span id="account-btn" data-field="accountIdentityNameAvatar">{accountIdentityNameAvatar}</span>
  </header>
  <nav><a href="/home" aria-current={pathname === '/home' || pathname === '/' ? 'page' : undefined}>Home</a></nav>
  <main class="content">{@render children?.()}</main>
</div>`;
		expect(verifyUi(plan, JSON.stringify({ files: [{ path: shellPath, content: goodShell }] }))).toEqual([]);

		const badShell = goodShell.replace('{@render topbarActions?.()}', '{@render evilSnippet?.()}');
		const badIssues = verifyUi(plan, JSON.stringify({ files: [{ path: shellPath, content: badShell }] }));
		expect(badIssues.some((i) => i.includes('Hand-written glue: RenderTag'))).toBe(true);
	});

	it('ProjectParts 092935 regression: ignores synthetic @harness.local bot email stem (builder) while naming exact field paths on real leaks', () => {
		const plan = {
			target: 'ProjectParts',
			states: [
				{
					name: 'populated',
					fixtureProps: {
						'src/pages/ProjectParts.svelte': {
							overview: {
								changedParts: [{ id: 'report-factory', title: 'Report builder' }]
							}
						}
					}
				}
			],
			design: [],
			bindings: []
		};

		// Synthetic pin-repo git config (builder@harness.local) must NOT falsely flag "Report builder"
		expect(
			privacyIssuesInPlan(plan, {
				gitUserName: 'Harness Pin Builder',
				gitUserEmail: 'builder@harness.local',
				homeDir: '/Users/someoneelse'
			})
		).toEqual([]);

		// Real personal identity or local home path MUST still fail AND name the exact offending field path
		const leakPlan = {
			...plan,
			states: [
				{
					name: 'populated',
					fixtureProps: {
						'src/pages/ProjectParts.svelte': {
							overview: {
								changedParts: [{ id: 'p1', title: 'Owned by Taylor Morgan', screenshot: '/Users/taylormorgan/shot.png' }]
							}
						}
					}
				}
			]
		};
		const hits = privacyIssuesInPlan(leakPlan, {
			gitUserName: 'Taylor Morgan',
			gitUserEmail: 'taylormorgan@company.dev',
			homeDir: '/Users/taylormorgan'
		});
		expect(hits.some((h) => h.includes('plan(ProjectParts).states[0].fixtureProps["src/pages/ProjectParts.svelte"].overview.changedParts[0].title'))).toBe(true);
		expect(hits.some((h) => h.includes('plan(ProjectParts).states[0].fixtureProps["src/pages/ProjectParts.svelte"].overview.changedParts[0].screenshot'))).toBe(true);

		// Object keys containing personal names or home paths must also be caught
		const keyLeakPlan = {
			...plan,
			states: [{ name: 'populated', fixtureProps: { '/Users/taylormorgan/ProjectParts.svelte': { ok: true } } }]
		};
		const keyHits = privacyIssuesInPlan(keyLeakPlan, {
			gitUserName: 'Taylor Morgan',
			gitUserEmail: 'taylormorgan@company.dev',
			homeDir: '/Users/taylormorgan'
		});
		expect(keyHits.some((h) => h.includes('(key)') && h.includes('home directory path'))).toBe(true);
	});
});
