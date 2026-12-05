// @harness-uid u_ycw5bvew23
import type { HomeInfoCard } from '$reports/lib/projects-sessions/hub-home/homeForYou.types';
import type { BoardViewCard } from './hubHomeBoardView.types';

export function forYouBoardCards(items: HomeInfoCard[]): BoardViewCard[] {
	return items.map((info) => ({
		column: 'needs',
		project: info.project,
		info,
		row: {
			key: `info:${info.itemId}`,
			itemId: info.itemId,
			title: info.title,
			state: 'finished',
			outcome: null,
			status: 'done',
			stage: null,
			now: null,
			owner: null,
			computer: null,
			model: null,
			startedAt: null,
			updatedAt: info.messages[0].at
		}
	}));
}
