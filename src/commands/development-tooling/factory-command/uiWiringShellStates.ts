import type { BindingLike, StateLike } from './uiWiringReplayNormalize.types';
import type { ComponentSlotMap } from './uiWiringSlotMap';

const SHELL_COMP = 'packages/reports/src/built/components/HubPagesShell.svelte';

const NOT_APPLICABLE_REASON =
	'HubPagesShell receives no loading/empty/error/disabled/offline props in v13; live state comes later.';

const SAMPLE_BASE = {
	accountIdentityNameAvatar: 'Sam Example',
	activeScopeWorkPersonal: 'work',
	pathname: '/home',
	sampleMode: true,
	sampleNotice: null,
	staleNotice: null,
	agentName: 'Atlas',
	unread: 2
};

export function isHubPagesShellTarget(target: string): boolean {
	return /^HubPagesShell$/i.test(target.trim());
}

function shellUiLocalBinding(kind: 'field' | 'action', selector: string, label: string, prop: string): BindingLike {
	return {
		kind, selector, label, component: SHELL_COMP, prop, factory: 'ui-local', step: prop, port: prop,
		apiRequest: 'local only', module: `output/built-factories/ui-local/steps/${prop}/${prop}.ts`,
		moduleSha256: null, definitionSha256: null
	};
}

/** Ensure HubPagesShell plan bindings use openDock/agentName/unread (no chiefOfStaff) plus sampleMode, sampleNotice, staleNotice, and onDismissNotice. */
export function ensureHubPagesShellBindings(
	bindings: BindingLike[]
): { bindings: BindingLike[]; changed: boolean } {
	const comp = bindings.find((b) => /HubPagesShell\.svelte$/i.test(b.component))?.component;
	if (comp !== SHELL_COMP) return { bindings, changed: false };
	const wanted: BindingLike[] = [
		shellUiLocalBinding('field', '[data-sample-banner="true"]', 'Sample mode pill', 'sampleMode'),
		shellUiLocalBinding('field', '[data-shell-notice="true"]', 'Single sample mode notice', 'sampleNotice'),
		shellUiLocalBinding('field', '[data-stale-notice="true"]', 'Quiet stale-data notice on failed refresh', 'staleNotice'),
		shellUiLocalBinding('field', 'button#chief-btn.chief-btn .dock-label', 'Active dock agent name (from data)', 'agentName'),
		shellUiLocalBinding('field', 'button#chief-btn.chief-btn .dock-unread', 'Unread chat count badge (from data)', 'unread'),
		shellUiLocalBinding('action', 'button#chief-btn.chief-btn', 'Open chat dock for selected agent', 'openDock'),
		shellUiLocalBinding('action', 'button[data-action="onDismissNotice"]', 'Dismiss', 'onDismissNotice')
	];
	let changed = false;
	const next = bindings.filter((b) => {
		if (b.component === SHELL_COMP && b.prop === 'chiefOfStaff') {
			changed = true;
			return false;
		}
		return true;
	});
	for (const entry of wanted) {
		if (!next.some((b) => b.component === SHELL_COMP && b.prop === entry.prop)) {
			next.push(entry);
			changed = true;
		}
	}
	return { bindings: next, changed };
}

/** Canonical v13 states for HubPagesShell (sample mode, single notice, live mode, no personal names). */
export function hubPagesShellStates(): StateLike[] {
	return [
		{
			name: 'populated',
			when: 'Signed-in sample mode on /home with Work scope active and no notice',
			shows:
				'Brand header, Sample pill in topbar slot, Work active, topbarActions left of #account-btn ("Sam Example", "S"), 9-item sidebar without "Needs you" (/home active), Chief button, and children.',
			fixtureProps: { [SHELL_COMP]: { ...SAMPLE_BASE } }
		},
		{
			name: 'personalActive',
			when: 'Personal scope toggle active on /home',
			shows:
				'Personal scope button (#scope-personal) has aria-pressed="true", Work (#scope-work) has aria-pressed="false".',
			fixtureProps: { [SHELL_COMP]: { ...SAMPLE_BASE, activeScopeWorkPersonal: 'personal' } }
		},
		{
			name: 'projectsActive',
			when: 'User is on /projects',
			shows:
				'Projects navigation link (/projects) has aria-current="page" and active highlight; Home link is inactive.',
			fixtureProps: { [SHELL_COMP]: { ...SAMPLE_BASE, pathname: '/projects' } }
		},
		{
			name: 'phoneMenuOpen',
			when: 'User taps More (#nav-more) in the phone bottom tabbar',
			shows:
				'Phone More overflow menu (nav.more-menu) opens with links to Projects, Scheduled, Plans, Settings, and Vault; #nav-more has aria-expanded="true".',
			fixtureProps: { [SHELL_COMP]: { ...SAMPLE_BASE } },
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
			fixtureProps: { [SHELL_COMP]: { ...SAMPLE_BASE } },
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
		{
			name: 'noticeShown',
			when: 'Sample-mode action triggers a shell notice',
			shows:
				'Single fixed sample-mode notice ([data-shell-notice="true"]) with visible text and keyboard-accessible Dismiss button (44px on phone), moving no page content and never covered by Sample data pill.',
			fixtureProps: {
				[SHELL_COMP]: { ...SAMPLE_BASE, sampleNotice: 'Sample mode: answer recorded locally — nothing sent.' }
			}
		},
		{
			name: 'noticeReplaced',
			when: 'A second sample-mode action triggers a new notice while one is already shown',
			shows:
				'Only the newest sample-mode notice is visible (at most one notice; replaces previous without stacking).',
			fixtureProps: {
				[SHELL_COMP]: { ...SAMPLE_BASE, sampleNotice: 'Sample mode: feedback recorded locally — nothing sent.' }
			}
		},
		{
			name: 'noticeDismissed',
			when: 'User clicks Dismiss on the active sample-mode notice',
			shows: 'Notice closes ([data-shell-notice="true"] removed) and onDismissNotice fires once.',
			fixtureProps: {
				[SHELL_COMP]: { ...SAMPLE_BASE, sampleNotice: 'Sample mode: answer recorded locally — nothing sent.' }
			},
			reach: {
				clicks: [{ selector: 'button[data-action="onDismissNotice"]' }],
				actions: [{ prop: 'onDismissNotice', outcome: 'resolves', expectedCalls: 1 }],
				expectClosedAfter: ['[data-shell-notice="true"]']
			}
		},
		{
			name: 'live',
			when: 'Live mode (sampleMode is false)',
			shows: 'No Sample data pill and no sample-mode notice rendered anywhere in the shell.',
			fixtureProps: {
				[SHELL_COMP]: { ...SAMPLE_BASE, sampleMode: false, sampleNotice: 'Sample mode: hidden in live mode' }
			}
		},
		{
			name: 'staleNoticeShown',
			when: 'Live mode when a later read fails while last good data stays visible',
			shows: 'Quiet single-line notice ([data-stale-notice="true"], role="status") above main showing staleNotice without hiding page content.',
			fixtureProps: {
				[SHELL_COMP]: { ...SAMPLE_BASE, sampleMode: false, staleNotice: 'Shown as of 10:15. Your Mac did not answer just now.' }
			}
		},
		{ name: 'agentChiefName', when: 'Selected dock agent happens to be named Chief of Staff (ordinary data value)', shows: 'Dark chat dock button renders "Chief of Staff" from agentName with aria-label="Open chat with Chief of Staff".', fixtureProps: { [SHELL_COMP]: { ...SAMPLE_BASE, agentName: 'Chief of Staff', unread: 1 } } },
		{ name: 'longAgentName', when: 'Long agent name on 320px/390px narrow viewport', shows: 'Dock button truncates long agentName cleanly without overflowing; topbar Personal and Feedback have zero overlap at 320px.', fixtureProps: { [SHELL_COMP]: { ...SAMPLE_BASE, agentName: 'Release Engineering Coordinator', unread: 12 } } },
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
				selector: '[data-sample-banner="true"]',
				kind: 'badge',
				label: 'Sample data pill in topbar slot (sampleMode only, no overlap)',
				source: 'sampleMode',
				optional: true
			},
			{ selector: '[data-shell-notice="true"]', kind: 'body', label: 'Single fixed sample notice with 44px Dismiss (sampleMode only)', source: 'sampleNotice', optional: true },
			{ selector: '[data-stale-notice="true"]', kind: 'meta', label: 'Quiet stale-data line above main when a later live read fails', source: 'staleNotice', optional: true },
			{ selector: 'main.content', kind: 'body', label: 'Nested route page content rendered via {@render children?.()}', source: 'children', optional: true }
		]
	};
}
