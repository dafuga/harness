// @harness-uid u_nyasks2brd
import { compareHomeBoardCards } from '$reports/lib/projects-sessions/hub-home/homeBoardCards';
import type { HomeBoardCard } from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import type { HomeOpenAsk } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { areaOf } from '$reports/lib/projects-sessions/hub-home/homeScope';
import type * as View from './hubHomeBoardView.types';

/** An ask whose item has no card still has to be answerable from the board. */
function askCard(ask: HomeOpenAsk): HomeBoardCard {
	return {
		column: 'blocked',
		project: ask.agentName,
		...(ask.area && { area: ask.area }),
		row: {
			key: `ask:${ask.itemId}`,
			itemId: ask.itemId,
			title: ask.title,
			state: 'blocked',
			outcome: null,
			status: 'blocked',
			stage: null,
			now: ask.question,
			owner: null,
			computer: null,
			model: null,
			startedAt: null,
			updatedAt: ask.since
		}
	};
}

/**
 * @pure Every card in the column it is drawn in. An unfinished task with an open question needs
 * you, longest wait first; any other blocked task waits on something else. With `tags`, each card
 * carries its area.
 */
export function askedCards(
	cards: HomeBoardCard[],
	asks: HomeOpenAsk[],
	tags = false
): View.BoardViewCard[] {
	const open = new Map(asks.map((ask) => [ask.itemId, ask]));
	const listed = new Set(cards.map((card) => card.row.itemId));
	const missing = asks.filter((ask) => !listed.has(ask.itemId)).map(askCard);
	return [...cards, ...missing]
		.map((card): View.BoardViewCard => {
			const ask = card.column === 'done' ? undefined : open.get(card.row.itemId);
			const tag = tags ? { tag: areaOf(card) } : {};
			if (ask) return { ...card, ...tag, column: 'needs', ask };
			return { ...card, ...tag, column: card.column === 'blocked' ? 'waiting' : card.column };
		})
		.sort(
			(a, b) =>
				Number(Boolean(b.ask)) - Number(Boolean(a.ask)) ||
				(a.ask && b.ask ? a.ask.since.localeCompare(b.ask.since) : compareHomeBoardCards(a, b))
		);
}
