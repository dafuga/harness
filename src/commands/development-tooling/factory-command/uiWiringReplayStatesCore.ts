// @harness-uid u_kw7hf3onif
import type { NormalizablePlan, StateLike, StateRes } from './uiWiringReplayNormalize.types';
import { MIXED_TASKS_SAMPLE, SETTINGS_POPULATED_SAMPLE } from './uiWiringReplaySamples';

const TASK_CARD_KEY = 'packages/reports/src/built/components/TaskCard.svelte';
const PROJECT_CARD_KEY = 'packages/reports/src/built/components/ProjectCard.svelte';
const PLAN_CARD_KEY = 'packages/reports/src/built/components/PlanCard.svelte';
const ASK_FORM_KEY = 'packages/reports/src/built/components/AskAnswerForm.svelte';
const COS_COMP_KEY = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';

function normalizeSettingsState(st: StateLike, plan: NormalizablePlan, pageComp?: string): StateRes {
	if (st.name === 'populated' && !st.notApplicable && pageComp && st.fixtureProps?.[pageComp]) {
		const wanted = 'Full-width card (width:100%, max-width:880px), Account with Sign out wired to SignOut, Usage showing Claude: 71% left, separate name/status/time columns (timeLabel + explicit status map), one empty sentence per section';
		return {
			changed: true,
			state: { ...st, shows: wanted, fixtureProps: { ...st.fixtureProps, [pageComp]: { ...st.fixtureProps[pageComp], ...SETTINGS_POPULATED_SAMPLE } } }
		};
	}
	if (st.name === 'empty' && !st.notApplicable) {
		const wanted = 'PageHeading title Settings, Account with Sign out, and one empty sentence per section ("No linked devices yet.", "No linked computers yet.", "No usage data yet.", "No projects yet.")';
		return st.shows !== wanted ? { changed: true, state: { ...st, shows: wanted } } : { changed: false, state: st };
	}
	if (st.name === 'disabled' && pageComp) {
		const pop = plan.states.find((s) => s.name === 'populated');
		if (pop?.fixtureProps?.[pageComp]) {
			return {
				changed: true,
				state: {
					name: 'disabled',
					when: 'Hub is running in Sample mode (Sign out disabled)',
					shows: 'PageHeading title Settings, Sample mode notice ("Sample mode: Sign out is disabled."), and button#pg-sign-out disabled',
					fixtureProps: { ...pop.fixtureProps, [pageComp]: { ...pop.fixtureProps[pageComp], session: { configured: false, clientId: null, actor: null } } }
				}
			};
		}
	}
	return { changed: false, state: st };
}

function normalizeTasksState(st: StateLike, pageComp?: string): StateRes {
	if (st.notApplicable || !pageComp || !st.fixtureProps?.[pageComp]) return { changed: false, state: st };
	if (st.name === 'populated') {
		return {
			changed: true,
			state: {
				...st,
				shows: 'PageHeading title Tasks, status filter (All / In progress / Blocked / Done, initialStatus default all), and TaskCards with explicit status map and Open task link; one empty sentence per filter when empty',
				fixtureProps: {
					...st.fixtureProps,
					[pageComp]: { ...st.fixtureProps[pageComp], tasks: MIXED_TASKS_SAMPLE, initialStatus: 'all' },
					...(st.fixtureProps[TASK_CARD_KEY] ? { [TASK_CARD_KEY]: { task: MIXED_TASKS_SAMPLE[0] } } : {})
				}
			}
		};
	}
	if (st.name === 'empty') {
		return {
			changed: true,
			state: { ...st, fixtureProps: { ...st.fixtureProps, [pageComp]: { ...st.fixtureProps[pageComp], tasks: [], initialStatus: 'all' } } }
		};
	}
	return { changed: false, state: st };
}

function normalizeChiefLoadingOrError(st: StateLike, plan: NormalizablePlan): StateRes {
	const pop = plan.states.find((s) => s.name === 'populated');
	if (!pop?.fixtureProps?.[COS_COMP_KEY]) return { changed: false, state: st };
	const isLoad = st.name === 'loading';
	return {
		changed: true,
		state: {
			name: st.name,
			when: isLoad ? 'loading prop is true while fetching computers, messages, and session' : 'loadError prop carries a conversation load failure message',
			shows: isLoad
				? 'Header shows "Checking your computer..." with muted dot (never "No computer linked"); calm loading status ("Loading Chief of Staff…") with composer disabled until ready; never wipes existing messages on refresh'
				: 'Header shows "Connection unknown" with grey dot (never "No computer linked"); error notice ("Could not load chat right now. Try again in a moment.") with "Try again" button (button.cos-retry-btn, 44px on phone) calling onRetry once',
			fixtureProps: {
				...pop.fixtureProps,
				[COS_COMP_KEY]: {
					...pop.fixtureProps[COS_COMP_KEY],
					computers: [],
					messages: [],
					draft: '',
					sampleMode: false,
					loading: isLoad,
					loadError: isLoad ? null : 'Could not load chat right now. Try again in a moment.',
					...(isLoad ? { session: { actor: null, configured: false, clientId: null, emailProof: null } } : {})
				}
			},
			...(isLoad
				? {}
				: {
						reach: {
							clicks: [{ selector: 'button.cos-retry-btn' }],
							action: { prop: 'onRetry', outcome: 'resolves', expectedCalls: 1 },
							expectedActionCalls: 1
						}
					})
		}
	};
}

function normalizeChiefAndVaultState(st: StateLike, plan: NormalizablePlan): StateRes {
	if (plan.target === 'HubVaultPage' && st.name === 'pending approval') {
		const pop = plan.states.find((s) => s.name === 'populated');
		if (!pop?.fixtureProps) return { changed: false, state: st };
		return {
			changed: true,
			state: {
				name: 'pending approval',
				when: 'Pending tab active with approval requests waiting for user decision',
				shows: 'Pending filter selected (aria-pressed="true"), showing pending VaultRequestCards with amber pending badge and requested time via timeLabel',
				fixtureProps: pop.fixtureProps,
				reach: { clicks: [{ selector: 'button#pg-pending' }] },
				sameViewAs: 'populated'
			} as StateLike
		};
	}
	if (plan.target !== 'ChiefOfStaffWidget') return { changed: false, state: st };
	if (st.name === 'loading' || st.name === 'error' || st.name === 'loadError') return normalizeChiefLoadingOrError(st, plan);
	if (st.name === 'populated' && !st.notApplicable) {
		const wanted = 'Status dot green ONLY when computer is online (muted when offline), day divider ("Today", "Dec 13") never time, sampleMode=false, and empty draft composer';
		return st.shows !== wanted ? { changed: true, state: { ...st, shows: wanted } } : { changed: false, state: st };
	}
	return { changed: false, state: st };
}

function normalizeProjectsState(st: StateLike, pageComp: string): StateRes {
	const list = st.fixtureProps?.[pageComp]?.projects as Array<Record<string, unknown>> | undefined;
	if (!Array.isArray(list) || !list.length) return { changed: false, state: st };
	const nextList = list.map((proj, idx) => ({
		...proj,
		preview: idx === 0 ? { thumbUrl: '/part-previews/sample-page-thumb.webp', fullUrl: '/part-previews/sample-page-full.webp' } : null
	}));
	return {
		changed: true,
		state: {
			...st,
			shows: 'Left-aligned PageHeading and ProjectCards with preview.thumbUrl from ListProjects (first accepted page in partPreviewManifest; null -> quiet project initials, never "No screenshot yet"), Created via timeLabel, Open project in card',
			fixtureProps: {
				...st.fixtureProps,
				[pageComp]: { ...st.fixtureProps![pageComp], projects: nextList },
				...(st.fixtureProps?.[PROJECT_CARD_KEY] ? { [PROJECT_CARD_KEY]: { project: nextList[0] } } : {})
			}
		}
	};
}

function normalizePlansState(st: StateLike, pageComp: string): StateRes {
	if (st.name === 'empty') {
		const wanted = 'PageHeading title Plans and a visible sentence "No plans yet", with no plan cards';
		return st.shows !== wanted ? { changed: true, state: { ...st, shows: wanted } } : { changed: false, state: st };
	}
	if (st.name !== 'populated') return { changed: false, state: st };
	const list = st.fixtureProps?.[pageComp]?.plans as Array<Record<string, unknown>> | undefined;
	if (!Array.isArray(list) || !list.length) return { changed: false, state: st };
	const nextList = list.map((p) => ({
		...p,
		updatedAt: typeof p.updatedAt === 'string' && !/^\d{4}-\d{2}-\d{2}T/.test(p.updatedAt) ? '2026-12-13T09:00:00.000Z' : p.updatedAt,
		syncedAt: typeof p.syncedAt === 'string' && !/^\d{4}-\d{2}-\d{2}T/.test(p.syncedAt) ? '2026-12-13T09:02:00.000Z' : p.syncedAt
	}));
	return {
		changed: true,
		state: {
			...st,
			fixtureProps: {
				...st.fixtureProps,
				[pageComp]: { ...st.fixtureProps![pageComp], plans: nextList },
				...(st.fixtureProps?.[PLAN_CARD_KEY] ? { [PLAN_CARD_KEY]: { plan: nextList[0] } } : {})
			}
		}
	};
}

function normalizeCollectionPageState(st: StateLike, target: string, pageComp?: string): StateRes {
	if (target === 'HubAgentsPage' && st.name === 'populated' && !st.notApplicable) {
		const wanted = 'Centred grid on tablet/phone (1 column at 390px), status line with space both sides of dot ("Active · Primary Mac"), >=12px gap before task title, and Open chat button';
		return st.shows !== wanted ? { changed: true, state: { ...st, shows: wanted } } : { changed: false, state: st };
	}
	if (st.notApplicable || !pageComp || !st.fixtureProps?.[pageComp]) return { changed: false, state: st };
	if (target === 'HubProjectsPage' && st.name === 'populated') return normalizeProjectsState(st, pageComp);
	if (target === 'HubPlansPage') return normalizePlansState(st, pageComp);
	return { changed: false, state: st };
}

export function normalizeHubPageState(st: StateLike, plan: NormalizablePlan, pageComp?: string): StateRes {
	let next = st;
	let changed = false;
	if (plan.target === 'HubSettingsPage') {
		const res = normalizeSettingsState(next, plan, pageComp);
		next = res.state;
		changed = changed || res.changed;
	}
	if (plan.target === 'HubTasksPage') {
		const res = normalizeTasksState(next, pageComp);
		next = res.state;
		changed = changed || res.changed;
	}
	if (/^(?:Hub)?NeedsYouAnswer(?:Page)?$/i.test(plan.target)) {
		const lower = next.name.trim().toLowerCase();
		if (lower === 'disabled' && !next.notApplicable) {
			return { state: { name: 'disabled', notApplicable: 'Covered by populated (Submit answer disabled before selection) and sending (controls disabled while sending)' }, changed: true };
		}
		if (lower === 'pending approval' && !next.notApplicable) {
			return { state: { name: 'pending approval', notApplicable: 'Covered by confirming (confirm warning shown before sending)' }, changed: true };
		}
		if (!next.notApplicable && next.fixtureProps) {
			const fp = { ...next.fixtureProps };
			const formProps = fp[ASK_FORM_KEY];
			const first = Array.isArray(formProps?.options) && formProps.options.length === 1 ? (formProps.options[0] as Record<string, unknown>) : undefined;
			if (first && typeof first === 'object' && Array.isArray(first.options) && first.options.length > 0) {
				changed = true;
				fp[ASK_FORM_KEY] = { ...formProps, options: first.options };
			}
			const pKey = pageComp && fp[pageComp] ? pageComp : Object.keys(fp).find((k) => k.endsWith('/HubNeedsYouAnswerPage.svelte'));
			if (pKey && fp[pKey] && fp[pKey].sampleMode === undefined) {
				changed = true;
				fp[pKey] = { sampleMode: false, ...fp[pKey] };
			}
			if (changed) next = { ...next, fixtureProps: fp };
		}
	}
	const cv = normalizeChiefAndVaultState(next, plan);
	next = cv.state;
	changed = changed || cv.changed;
	const col = normalizeCollectionPageState(next, plan.target, pageComp);
	return { state: col.state, changed: changed || col.changed };
}
