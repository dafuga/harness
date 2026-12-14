import type { Ask, Column, Lane, Review, TasksLive } from './HubTasksPage.types';

export const labels = {
	'needs-you': 'Needs you',
	todo: 'To do',
	blocked: 'Blocked',
	progress: 'In progress',
	done: 'Done'
} as const;
export const order = Object.keys(labels) as Column[];
const errors: Record<string, string> = {
	'not-connected': 'This device is not connected yet.',
	'none-linked': 'Link a computer to see tasks.',
	'list-unreadable': 'Could not check your computers.',
	'no-answer': 'No linked computer answered.',
	'update-app': 'Update the app on your linked computer.',
	'update-page': 'Reload this page to update it.',
	'tracker-unreadable': 'Could not read tasks on your computer.',
	partial: 'Some tasks may be missing.',
	unreadable: 'Some tasks could not be read.'
};
export function notice(state?: string) {
	return !state || state === 'ready' ? '' : (errors[state] ?? 'Tasks are unavailable.');
}

function same(a: Ask | undefined, b: Ask) {
	return !!a && JSON.stringify(a) === JSON.stringify(b);
}

// Keep receipt identity across route remounts, scoped to the owning adapter.
const sessions = new WeakMap<TasksLive, Map<string, Review>>();
export function pageFor(live: TasksLive) {
	const reviews = sessions.get(live) ?? new Map<string, Review>();
	sessions.set(live, reviews);
	const loading = new Set<Column>();
	let refreshing = false;
	const hidden = new Set<string>();
	const listeners = new Set<() => void>();
	function publish() {
		for (const listener of listeners) listener();
	}

	function board() {
		const data = live.board;
		const seen = new Set<string>();
		const asks = new Map<string, Ask>();
		const released = new Map<string, Ask | null>();
		for (const ask of data?.asks ?? [])
			released.set(ask.itemId, released.has(ask.itemId) ? null : ask);
		const columns: Lane[] = [];
		for (const column of order) {
			const part = data?.columns.find((row) => row.column === column);
			if (!part) continue;
			let sent = 0;
			const cards = part.cards.filter((task) => {
				if (task.column !== column || seen.has(task.id)) return false;
				seen.add(task.id);
				const ask = column === 'needs-you' && !task.held && released.get(task.id);
				if (ask) {
					const review = reviews.get(task.id);
					if ((hidden.has(task.id) || review?.phase === 'sent') && same(ask, review?.ask ?? ask)) {
						sent++;
						return false;
					}
					asks.set(task.id, ask);
				}
				return true;
			});
			// The visible total and position shrink together. The adapter keeps its source cursor.
			columns.push({
				...part,
				cards,
				offset: Math.max(0, part.offset - sent),
				total: Math.max(0, part.total - sent)
			});
		}
		return { data, columns, asks, loading: new Set(loading), refreshing };
	}
	function valid(ask: Ask) {
		return (
			!refreshing &&
			!live.board?.stale &&
			!live.board?.loadError &&
			same(board().asks.get(ask.itemId), ask)
		);
	}
	function reviewFor(ask: Ask) {
		const review = reviews.get(ask.itemId);
		return review && same(ask, review.ask) ? review : undefined;
	}
	async function read(column?: Column) {
		if (refreshing) return;
		if (column) {
			const part = live.board?.columns.find((row) => row.column === column);
			if (!part || part.offset >= part.total || loading.has(column)) return;
			loading.add(column);
		} else {
			if (loading.size) return;
			refreshing = true;
		}
		publish();
		try {
			if (column) await live.more(column);
			else await live.refresh();
		} finally {
			if (column) loading.delete(column);
			else refreshing = false;
			for (const [id, review] of reviews) {
				if (review.phase === 'pending' && !same(board().asks.get(id), review.ask)) {
					live.answers.cancel(id);
					reviews.delete(id);
				}
			}
			publish();
		}
	}
	async function stage(ask: Ask, choice: string | number) {
		const id = ask.itemId;
		if (
			!valid(ask) ||
			reviewFor(ask) ||
			['sending', 'unconfirmed'].includes(live.answers.get(id)?.phase ?? '')
		)
			return;
		if (typeof choice === 'string') {
			choice = choice.trim();
			if (ask.confirm || !choice || choice.length > 2000) return;
		} else if (!Number.isInteger(choice) || !ask.options[choice]) return;
		const review: Review = { ask: structuredClone(ask), choice, phase: 'pending' };
		reviews.set(id, review);
		// Ordinary submit sends immediately. Defer it until the visible Confirm action.
		if (ask.confirm) await live.answers.submit(ask, choice);
		publish();
	}
	function cancel(ask: Ask) {
		const review = reviewFor(ask);
		if (review?.phase !== 'pending') return;
		if (review.retry) {
			review.phase = review.retry;
		} else {
			live.answers.cancel(ask.itemId);
			reviews.delete(ask.itemId);
		}
		publish();
	}
	async function retry(ask: Ask) {
		const review = reviewFor(ask);
		if (!review || !valid(ask) || (review.phase !== 'refused' && review.phase !== 'unconfirmed'))
			return;
		review.retry = review.phase;
		review.phase = 'pending';
		// Sensitive retry only resets the original draft. Keep ordinary retries local.
		if (ask.confirm) await live.answers.retry(ask.itemId);
		publish();
	}
	async function confirm(ask: Ask) {
		const review = reviewFor(ask);
		if (!review || review.phase !== 'pending' || !valid(ask)) return;
		const id = ask.itemId;
		const actions = live.answers;
		const draft = actions.get(id);
		if (ask.confirm && (draft?.phase !== 'pending' || draft.option !== Number(review.choice) + 1))
			return;
		review.phase = 'sending';
		publish();
		try {
			if (ask.confirm) await actions.confirm(id);
			else if (review.retry) await actions.retry(id);
			else await actions.submit(review.ask, review.choice);
			const phase = actions.get(id)?.phase;
			review.phase = phase === 'sent' || phase === 'refused' ? phase : 'unconfirmed';
		} catch {
			review.phase = 'unconfirmed';
		}
		publish();
	}
	async function answerNow(ask: Ask, choice: number | string, confirmedBy?: MouseEvent) {
		const id = ask.itemId;
		if (!valid(ask) || hidden.has(id)) return;
		if (ask.confirm && (!confirmedBy?.isTrusted || !confirmedBy.eventPhase || typeof choice !== 'number')) return;
		if (typeof choice === 'number' ? !ask.options[choice] : !choice.trim() || choice.length > 2000) return;
		const prior = reviewFor(ask);
		if (prior && prior.phase !== 'refused' && prior.phase !== 'unconfirmed') return;
		if (prior?.phase === 'unconfirmed' && prior.choice !== choice) return;
		const actions = live.answers;
		const review: Review = { ask, choice, phase: 'sending' };
		reviews.set(id, review);
		hidden.add(id);
		publish();
		try {
			if (prior?.choice === choice) await actions.retry(id);
			else await actions.submit(ask, choice);
			const draft = actions.get(id);
			if (ask.confirm && draft?.phase === 'pending' && draft.option === Number(choice) + 1)
				await actions.confirm(id);
			const phase = actions.get(id)?.phase;
			review.phase = phase === 'sent' || phase === 'refused' ? phase : 'unconfirmed';
		} catch {
			review.phase = 'unconfirmed';
		} finally {
			hidden.delete(id);
			publish();
		}
		return review.phase;
	}
	function snapshot() {
		return { ...board(), reviews: new Map([...reviews].map(([id, r]) => [id, { ...r }])) };
	}
	return {
		read,
		answerNow,
		stage,
		cancel,
		retry,
		confirm,
		reviewFor,
		valid,
		snapshot,
		subscribe(run: (value: ReturnType<typeof snapshot>) => void) {
			const update = () => run(snapshot());
			listeners.add(update);
			update();
			return () => {
				listeners.delete(update);
			};
		}
	};
}
