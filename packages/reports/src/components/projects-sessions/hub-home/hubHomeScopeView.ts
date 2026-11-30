import {
	areaCounts,
	reminderArea,
	scopedRows
} from '$reports/lib/projects-sessions/hub-home/homeScope';
import type {
	HomeAreaRow,
	HomeScope
} from '$reports/lib/projects-sessions/hub-home/homeScope.types';
import type { HomeLiveOverview } from '$reports/lib/projects-sessions/hub-home/homeLive.types';
import type { HomeView } from './hubHomeView.types';

/** @pure One computer's answer with only the projects, cards and counts of the chosen area. */
export function scopedLive(live: HomeLiveOverview, scope: HomeScope): HomeLiveOverview {
	if (scope === 'both') return live;
	const board = live.board && {
		cards: scopedRows(live.board.cards, scope),
		counts: scopedRows(live.board.counts, scope)
	};
	return {
		...live,
		projects: scopedRows(live.projects, scope),
		// A private run names no area, and whatever names none is work.
		hiddenRuns: scope === 'work' ? live.hiddenRuns : 0,
		...(board && { board })
	};
}

/**
 * @pure Home as the switch shows it: the agents, questions, reminders and tasks of one area.
 * Computers, quota, plans and schedules are shared, so every choice keeps them.
 */
export function scopedHomeView(view: HomeView, scope: HomeScope): HomeView {
	if (scope === 'both') return view;
	const snapshot = view.computers?.snapshot;
	const live = snapshot?.liveOverview;
	return {
		...view,
		agents: view.agents && scopedRows(view.agents, scope),
		openAsks: scopedRows(view.openAsks, scope),
		reminders: view.reminders && view.reminders.filter((entry) => reminderArea(entry) === scope),
		computers:
			view.computers && snapshot && live
				? { ...view.computers, snapshot: { ...snapshot, liveOverview: scopedLive(live, scope) } }
				: view.computers
	};
}

/** @pure "2 work · 2 personal" where both kinds are listed together; nothing where one number says it. */
export function areaSplit(rows: HomeAreaRow[], scope: HomeScope): string {
	const { work, personal } = areaCounts(rows);
	return scope === 'both' && work && personal ? `${work} work · ${personal} personal` : '';
}

/** @pure What a list says when the chosen area has nothing in it, such as "No personal agents". */
export function emptyArea(scope: HomeScope, things: string, otherwise: string): string {
	return scope === 'both' ? otherwise : `No ${scope} ${things}`;
}
