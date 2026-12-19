// @harness-uid u_ycw5bcrd23
import { isWithin, WEEK_MS } from '../project-overview/projectOverviewItems';
import { homeText } from './homeTrackerText';
import { automatedNote, latestFailedRetest } from './homeWorkNow';
import { homeMapFields } from './homeWorkRows';
import type * as Board from './homeBoard.types';
import type {
	HomeBoard,
	HomeBoardCard,
	HomeBoardColumn,
	HomeBoardCount,
	HomeBoardWork
} from './homeBoard.types';
import type { HomeWorkRow } from './homeLive.types';

export type { HomeBoardWork } from './homeBoard.types';

/** Upper bound accepted by the linked Home payload. Counts include every eligible item. */
const homeBoardCardLimit = 8000;
const pullLink = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/(\d+)/g;
const priorities = ['urgent', 'normal', 'low'] as const;

/** @pure The column a listed row belongs in. */
export function homeBoardColumn(row: HomeWorkRow): HomeBoardColumn {
	if (row.status === 'done') return 'done';
	if (row.state === 'running') return 'progress';
	if (row.state === 'offline') return 'blocked';
	return row.state === 'blocked' && !row.launchHold ? 'blocked' : 'todo';
}

/** @pure The newest pull request linked in notes, oldest first. */
function pullRequest(notes: { text: string }[]): HomeBoardCard['pr'] {
	for (const note of [...notes].reverse()) {
		const found = [...note.text.matchAll(pullLink)].at(-1);
		if (!found) continue;
		const number = Number(found[1]);
		/** A link's own dots must not end the sentence that says it merged. */
		const sentences = notes.map((n) => n.text.replace(pullLink, 'pull/$1'));
		const merged = new RegExp(
			`merged[^.]{0,60}(#|pull/)${number}\\b|(#|pull/)${number}\\b[^.]{0,60}\\bmerged`,
			'i'
		);
		return {
			number,
			url: found[0],
			...(sentences.some((text) => merged.test(text)) && { merged: true as const })
		};
	}
}

/** @pure The newest notes people or sessions wrote, newest first; automated ones are left out. */
export function latestNotes(notes: { at: string; text: string }[], most = 2, longest = 180) {
	return notes
		.filter((note) => !automatedNote.test(note.text.trim()))
		.slice(-most)
		.reverse()
		.map((note) => ({
			at: new Date(note.at).toISOString(),
			text: homeText(note.text, longest) ?? ''
		}))
		.filter((note) => note.text);
}

function retestRow(row: HomeWorkRow, failedRetest: boolean): HomeWorkRow {
	if (!failedRetest) return row;
	return { ...row, title: homeText(`Failed retest · ${row.title}`, 200) ?? row.title };
}

/** @pure One listed item with its most pressing row. */
export function boardCard(work: HomeBoardWork): HomeBoardCard {
	const { item, row } = work;
	const notes = item.notes_log ?? [];
	const pr = pullRequest(notes);
	const failedRetest = latestFailedRetest(item);
	return {
		column: homeBoardColumn(row),
		project: homeText(item.project || item.agent, 200) ?? 'No project',
		row: retestRow(row, failedRetest),
		priority: priorities.find((priority) => priority === item.priority) ?? 'normal',
		due: item.due ? new Date(item.due).toISOString() : null,
		...(pr && { pr }),
		...homeMapFields(item),
		// A week of finished work would triple the answer with notes few people open.
		...((row.status !== 'done' || failedRetest) && { notes: latestNotes(notes) })
	};
}

/** @pure Most urgent first, then the newest change. Done is newest first. */
export function compareHomeBoardCards(a: Board.HomeBoardRanked, b: Board.HomeBoardRanked) {
	const rank = (card: Board.HomeBoardRanked) =>
		card.column === 'done' ? 0 : priorities.indexOf(card.priority ?? 'normal');
	return (
		rank(a) - rank(b) ||
		b.row.updatedAt.localeCompare(a.row.updatedAt) ||
		a.row.key.localeCompare(b.row.key)
	);
}

/** @pure The board of the listed items; done keeps the last seven days. */
export function buildHomeBoard(works: HomeBoardWork[], now: number): HomeBoard {
	const all = works
		.filter(({ item }) => item.status !== 'done' || isWithin(item.updated_at, WEEK_MS, now))
		.map(boardCard)
		.sort(compareHomeBoardCards);
	const counts = new Map<string, HomeBoardCount>();
	for (const card of all) {
		const count = counts.get(card.project) ?? {
			project: card.project,
			todo: 0,
			progress: 0,
			blocked: 0,
			done: 0
		};
		counts.set(card.project, count);
		count[card.column] += 1;
	}
	return { cards: all.slice(0, homeBoardCardLimit), counts: [...counts.values()] };
}
