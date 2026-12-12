// @harness-uid u_g7kdpz7bel
import type { ModelChatSessionAdapter } from '../../../adapters/agents-providers/AgyChatSessionAdapter.types';
import {
	formatHubDeliveredNote,
	formatHubRefusedNote,
	formatHubReplyNote,
	hubMessageLine
} from '../../../utils/projects-sessions/hubSessionMessages';
import type {
	TrackerChatSession,
	TrackerLocalApiDependencies
} from '../TrackerLocalApiService.types';
import { TrackerChatRegistry } from './trackerChatRegistry';

// Wrappers around a single open database share its live turns. A reopened connection recovers from SQLite.
const owners = new WeakMap<
	TrackerLocalApiDependencies['store']['database'],
	{
		adapters: Map<string, ModelChatSessionAdapter>;
		busy: Map<string, symbol>;
		unsubscribe?: () => void;
	}
>();

export class TrackerChatDelivery {
	readonly registry: TrackerChatRegistry;
	private readonly adapters: Map<string, ModelChatSessionAdapter>;
	private readonly busy: Map<string, symbol>;
	constructor(private readonly deps: TrackerLocalApiDependencies) {
		this.registry = new TrackerChatRegistry(deps.store, !!deps.options.chatNodes);
		const db = deps.store.database;
		const owner = owners.get(db) ?? {
			adapters: new Map<string, ModelChatSessionAdapter>(),
			busy: new Map<string, symbol>(),
			unsubscribe: undefined
		};
		owners.set(db, owner);
		this.adapters = owner.adapters;
		this.busy = owner.busy;
		owner.unsubscribe?.();
		owner.unsubscribe = watchChatJournal(deps, this);
		for (const row of this.registry.list()) {
			if (row.node !== deps.store.node || !this.registry.next(row.id)) continue;
			if (row.state === 'active') this.drain(row);
			else this.stop(row);
		}
	}
	unavailable(row: Pick<TrackerChatSession, 'node' | 'provider' | 'model'>): string | undefined {
		const nodes = this.deps.options.chatNodes;
		if (row.node === this.deps.store.node && !this.deps.options.chatAdapter)
			return 'chat adapter unavailable';
		if (!nodes) return undefined;
		const host = nodes().find((entry) => entry.node === row.node);
		if (!host?.online) return row.node + ' offline';
		const models = host.providers[row.provider];
		if (!models) return row.provider + ' unavailable on ' + row.node;
		return models.includes(row.model) ? undefined : 'model unavailable on ' + row.node;
	}
	start(row: TrackerChatSession): ModelChatSessionAdapter | undefined {
		const create = this.deps.options.chatAdapter;
		if (!create || row.node !== this.deps.store.node || this.unavailable(row)) return undefined;
		const current = this.adapters.get(row.id);
		if (current && current.status !== 'stopped') return current;
		try {
			const adapter = create(Object.freeze({ ...row }));
			if (adapter.status !== 'idle') return undefined;
			this.adapters.set(row.id, adapter);
			return adapter;
		} catch {
			return undefined;
		}
	}
	release(id: string): void {
		const adapter = this.adapters.get(id);
		this.adapters.delete(id);
		adapter?.stop();
	}
	stop(row: TrackerChatSession): void {
		this.registry.update({ ...row, state: 'stopped' }, this.adapters.get(row.id)?.conversationId);
		this.busy.delete(row.id);
		try {
			this.release(row.id);
		} finally {
			let turn;
			while ((turn = this.registry.next(row.id))) this.refuse(row, turn.id, 'chat stopped');
		}
	}
	drain(row: TrackerChatSession): void {
		if (row.node !== this.deps.store.node || this.busy.has(row.id)) return;
		const token = Symbol();
		this.busy.set(row.id, token);
		void this.run(row, token).catch(() => {
			// Keep the durable entry for recovery if the journal itself cannot commit.
			if (this.busy.get(row.id) === token) this.busy.delete(row.id);
		});
	}
	private refusalReason(row: TrackerChatSession) {
		return row.state === 'stopped' ? 'chat stopped' : this.unavailable(row);
	}
	private async run(row: TrackerChatSession, token: symbol) {
		while (this.busy.get(row.id) === token) {
			const turn = this.registry.next(row.id);
			if (!turn) break;
			const reason = this.refusalReason(row);
			if (reason) {
				this.refuse(row, turn.id, reason);
				continue;
			}
			if (turn.phase === 'delivered') {
				this.refuse(row, turn.id, 'chat interrupted before reply');
				continue;
			}
			this.record(row, turn.id, formatHubDeliveredNote(turn.id, 'chat-' + row.id), false);
			let reply: string;
			try {
				const adapter = this.start(this.registry.get(row.id));
				reply = adapter ? hubMessageLine(await adapter.sendTurn(turn.text)) : '';
			} catch {
				reply = '';
			}
			if (this.busy.get(row.id) !== token) return;
			if (reply) this.record(row, turn.id, formatHubReplyNote(turn.id, reply), true);
			else this.refuse(row, turn.id, 'chat adapter failed to reply');
		}
		if (this.busy.get(row.id) === token) this.busy.delete(row.id);
	}
	private refuse(row: TrackerChatSession, id: string, reason: string) {
		this.record(row, id, formatHubRefusedNote(id, reason), true);
	}
	private record(row: TrackerChatSession, id: string, text: string, done: boolean) {
		this.deps.store.appendLocal(
			{ itemId: row.item_id, fields: { 'note+': text }, actor: 'chat' },
			() => {
				this.registry.advance(id, done);
				if (done)
					this.registry.update(
						this.registry.get(row.id),
						this.adapters.get(row.id)?.conversationId
					);
			}
		);
	}
}

function watchChatJournal(deps: TrackerLocalApiDependencies, delivery: TrackerChatDelivery) {
	const nodes = deps.options.chatNodes;
	if (!nodes) return undefined;
	const sync = () => {
		for (const row of delivery.registry.project(nodes().map((entry) => entry.node)))
			delivery.drain(row);
	};
	sync();
	return deps.store.subscribe(sync);
}
