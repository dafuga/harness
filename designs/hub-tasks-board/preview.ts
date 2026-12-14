import type { Ask, Task, TasksLive } from '../../output/HubTasksPage/HubTasksPage.types';
import { order } from '../../output/HubTasksPage/HubTasksPage';

const examples = [
	[
		['Field guide', 'Choose the cover'],
		['Exhibition', 'Set the opening time']
	],
	[
		['Print studio', 'Check the page proofs', 'Waiting for the printer to send a colour sample.'],
		['Field guide', 'Finish the index', 'Page numbers depend on the final layout.']
	],
	[
		['Exhibition', 'Map the gallery', 'Placing the last six works in the east room.'],
		['Print studio', 'Prepare the catalogue', 'Checking captions against the image credits.'],
		['Field guide', 'Draw the trail markers', 'Testing contrast on recycled paper.']
	],
	[
		['Field guide', 'Write the introduction'],
		['Exhibition', 'Plan the audio tour'],
		['Print studio', 'Order paper samples']
	],
	[
		['Exhibition', 'Book the gallery'],
		['Field guide', 'Edit the route notes'],
		['Print studio', 'Archive the sketches']
	]
];
const columns = order.map((column, i) => {
	const cards = examples[i].map(
		([project, title, now], j): Task => ({
			id: 'example-' + i + '-' + j,
			column,
			title,
			project,
			now: now ?? null,
			kind: 'task',
			status: ['Open', 'Blocked', 'Running', 'Queued', 'Done'][i],
			owner: null,
			computer: null,
			startedAt: null,
			updatedAt: '2026-02-10'
		})
	);
	return { column, cards, total: cards.length, offset: cards.length };
});
const asks: Ask[] = columns[0].cards.map(({ id, title, project }, i) => ({
	itemId: id,
	title,
	agentId: 'demo-studio',
	agentName: project,
	since: '2026-02-10',
	question: i ? 'When should the doors open?' : 'Which finish should we print?',
	options: (i ? ['Noon', '2 pm'] : ['Matte', 'Gloss']).map((label, index) => ({
		label,
		effect: i ? 'Open at ' + label : 'Use a ' + label.toLowerCase() + ' finish',
		...(!index ? { recommended: true as const } : {})
	}))
}));
export const preview: TasksLive & { current?: TasksLive['current'] } = {
	board: {
		columns,
		asks,
		stale: false,
		state: 'ready',
		loadError: null,
		readAt: '2026-02-10',
		unreadable: 0
	},
	async refresh() {},
	async more() {},
	async detail(id) {
		this.current = {
			card: columns.flatMap((c) => c.cards).find((t) => t.id === id) ?? null,
			notes: [],
			state: 'ready',
			stale: false,
			loadError: null,
			readAt: '2026-02-10'
		};
	},
	answers: {
		async submit() {},
		async retry() {},
		async confirm() {},
		cancel() {},
		get: () => undefined
	}
};
