import type { StateLike } from './uiWiringReplayNormalize.types';
import type { ComponentSlotMap } from './uiWiringSlotMap';

const SHELL_COMP = 'packages/reports/src/built/components/HubPagesShell.svelte';

const NOT_APPLICABLE_REASON =
	'HubPagesShell receives no loading/empty/error/disabled/offline props in v13; live state comes later.';

export function isHubPagesShellTarget(target: string): boolean {
	return /^HubPagesShell$/i.test(target.trim());
}

/** Canonical v13 states for HubPagesShell (sample mode, no personal names, no Needs you in sidebar). */
export function hubPagesShellStates(): StateLike[] {
	return [
		{
			name: 'populated',
			when: 'Signed-in sample mode on /home with Work scope active',
			shows:
				'Brand header, Work active (#scope-work aria-pressed="true"), topbarActions left of #account-btn ("Sam Example", "S"), 9-item sidebar without "Needs you" (/home active), Chief of Staff button, and children.',
			fixtureProps: {
				[SHELL_COMP]: {
					accountIdentityNameAvatar: 'Sam Example',
					activeScopeWorkPersonal: 'work',
					pathname: '/home'
				}
			}
		},
		{
			name: 'personalActive',
			when: 'Personal scope toggle active on /home',
			shows:
				'Personal scope button (#scope-personal) has aria-pressed="true", Work (#scope-work) has aria-pressed="false".',
			fixtureProps: {
				[SHELL_COMP]: {
					accountIdentityNameAvatar: 'Sam Example',
					activeScopeWorkPersonal: 'personal',
					pathname: '/home'
				}
			}
		},
		{
			name: 'projectsActive',
			when: 'User is on /projects',
			shows:
				'Projects navigation link (/projects) has aria-current="page" and active highlight; Home link is inactive.',
			fixtureProps: {
				[SHELL_COMP]: {
					accountIdentityNameAvatar: 'Sam Example',
					activeScopeWorkPersonal: 'work',
					pathname: '/projects'
				}
			}
		},
		{
			name: 'phoneMenuOpen',
			when: 'User taps More (#nav-more) in the phone bottom tabbar',
			shows:
				'Phone More overflow menu (nav.more-menu) opens with links to Projects, Scheduled, Plans, Settings, and Vault; #nav-more has aria-expanded="true".',
			fixtureProps: {
				[SHELL_COMP]: {
					accountIdentityNameAvatar: 'Sam Example',
					activeScopeWorkPersonal: 'work',
					pathname: '/home'
				}
			},
			reach: {
				clicks: [{ selector: 'button#nav-more.nav-item' }],
				actions: [{ prop: 'morePhone', outcome: 'resolves', expectedCalls: 1 }]
			}
		},
		{
			name: 'phoneMenuEscapeCloses',
			when: 'User opens phone More menu and presses Escape',
			shows:
				'Pressing Escape closes nav.more-menu (aria-expanded="false") and returns focus to button#nav-more.',
			fixtureProps: {
				[SHELL_COMP]: {
					accountIdentityNameAvatar: 'Sam Example',
					activeScopeWorkPersonal: 'work',
					pathname: '/home'
				}
			},
			reach: {
				clicks: [
					{ selector: 'button#nav-more.nav-item' },
					{ selector: 'button#nav-more.nav-item', press: 'Escape' }
				],
				actions: [{ prop: 'morePhone', outcome: 'resolves', expectedCalls: 1 }],
				expectClosedAfter: ['nav.more-menu'],
				expectFocusedAfter: 'button#nav-more.nav-item'
			}
		},
		{ name: 'loading', notApplicable: NOT_APPLICABLE_REASON },
		{ name: 'empty', notApplicable: NOT_APPLICABLE_REASON },
		{ name: 'error', notApplicable: NOT_APPLICABLE_REASON },
		{ name: 'disabled', notApplicable: NOT_APPLICABLE_REASON },
		{ name: 'offline', notApplicable: NOT_APPLICABLE_REASON },
		{ name: 'pending approval', notApplicable: NOT_APPLICABLE_REASON }
	];
}

export function hubPagesShellSlotMap(): ComponentSlotMap {
	return {
		component: SHELL_COMP,
		containerSelector: 'div.app-shell, div.shell',
		slots: [
			{
				selector: 'header .topbar-actions',
				kind: 'meta',
				label: 'Optional topbarActions snippet left of #account-btn (FeedbackWidget)',
				source: 'topbarActions',
				optional: true
			},
			{
				selector: 'button#account-btn',
				kind: 'button',
				label: 'Account button with dynamic initial + accountIdentityNameAvatar',
				source: 'accountIdentityNameAvatar'
			},
			{
				selector: 'div.scope',
				kind: 'meta',
				label: 'Work / Personal scope toggle driven by activeScopeWorkPersonal',
				source: 'activeScopeWorkPersonal'
			},
			{
				selector: 'nav.sidebar',
				kind: 'meta',
				label: '9 primary routes without "Needs you"; active route driven by pathname',
				source: 'pathname'
			},
			{
				selector: 'main.content',
				kind: 'body',
				label: 'Nested route page content rendered via {@render children?.()}',
				source: 'children',
				optional: true
			}
		]
	};
}
