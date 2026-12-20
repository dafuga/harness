// @harness-uid u_gvqtr5mdwv
import { z } from 'zod';
import { createTrackerSpokeRequester } from '../TrackerSpokeSyncService';
import type { AgentControlCommand, TrackerAgentControlOptions } from './trackerAgentControl.types';

const identity = z.string().refine((value) => !!value.trim());
export const agentControlCommand = z.strictObject({
	actor: identity,
	project: identity,
	requestId: identity,
	host: identity,
	run: z.union([z.int().positive(), identity]),
	action: z.enum(['pause', 'resume']),
	position: z.int().nonnegative()
});
const pending = agentControlCommand
	.extend({ status: z.literal('pending').optional() })
	.transform(({ status: _status, ...command }) => command);
const poll = z.strictObject({ commands: z.array(pending) });
const result = z.strictObject({ accepted: z.boolean() });
const receipt = agentControlCommand.extend({ status: z.enum(['failed', 'applied']) });

const running = z.object({
	node: identity.optional(),
	item_id: identity,
	started_at: z.int().positive(),
	ended_at: z.null().optional(),
	state: z.literal('running'),
	project: identity,
	revision: z.int().nonnegative().optional()
});

function localTarget({ runs }: TrackerAgentControlOptions, command: AgentControlCommand) {
	const id = Number(command.run);
	if (!z.int().positive().safeParse(id).success || String(id) !== String(command.run))
		return undefined;
	const matches = runs.activeLocal().filter((row) => row.id === id);
	if (matches.length !== 1) return undefined;
	const parsed = running.safeParse(matches[0]);
	if (!parsed.success) return undefined;
	const row = parsed.data;
	// activeLocal reads the local runs table, whose rows normally omit node.
	if ((row.node ?? command.host) !== command.host || row.project !== command.project)
		return undefined;
	if ((row.revision ?? command.position) !== command.position) return undefined;
	return { id, itemId: row.item_id, startedAt: row.started_at };
}

function uniqueCommands(commands: AgentControlCommand[], node: string) {
	const requests = new Map<string, AgentControlCommand>();
	const runs = new Set<string>();
	for (const command of commands) {
		if (command.host !== node) continue;
		const key = JSON.stringify([command.actor, command.project, command.requestId]);
		const prior = requests.get(key);
		if (prior && JSON.stringify(prior) === JSON.stringify(command)) continue;
		if (prior || runs.has(String(command.run))) throw new Error('Conflicting Tracker controls');
		requests.set(key, command);
		runs.add(String(command.run));
	}
	return [...requests.values()];
}

function reserve(options: TrackerAgentControlOptions, command: AgentControlCommand, key: string) {
	const { store } = options;
	const target = localTarget(options, command);
	const cursor =
		target &&
		'agent_position:' +
			JSON.stringify([command.host, command.project, target.id, target.itemId, target.startedAt]);
	const prior = cursor ? store.getMeta(cursor) : null;
	const stale = prior !== null && !(command.position > Number(prior));
	// Reserve before dispatch. A crash or uncertain outcome must never repeat a control.
	store.writeMeta({
		[key]: JSON.stringify({ ...command, status: 'failed' }),
		...(cursor && !stale ? { [cursor]: String(command.position) } : {})
	});
	return stale ? undefined : target;
}

async function decide(
	options: TrackerAgentControlOptions,
	command: AgentControlCommand,
	signal: AbortSignal
) {
	const { store, transition } = options;
	const key =
		'agent_control:' +
		JSON.stringify([command.host, command.actor, command.project, command.requestId]);
	const saved = store.getMeta(key);
	if (saved !== null) {
		const { status, ...prior } = receipt.parse(JSON.parse(saved));
		if (JSON.stringify(prior) !== JSON.stringify(command))
			throw new Error('Conflicting Tracker control');
		return status;
	}
	const target = reserve(options, command, key);
	if (!target || !transition) return 'failed';
	const pause = command.action === 'pause';
	try {
		const observed = await transition(
			Object.freeze(command),
			{ ...target, expected: pause ? 'running' : 'paused' },
			signal
		);
		if (observed !== (pause ? 'paused' : 'running')) return 'failed';
	} catch {
		return 'failed';
	}
	store.writeMeta({ [key]: JSON.stringify({ ...command, status: 'applied' }) });
	return 'applied';
}

/** Create once per node-scoped hub link. The managed launcher has no reversible per-run control. */
export function trackerAgentControl(options: TrackerAgentControlOptions) {
	const { store, link } = options;
	if (!link.nodeScoped || link.link === 'peer')
		throw new TypeError('Expected node-scoped Tracker hub');
	let busy = false;
	return async (signal: AbortSignal) => {
		signal.throwIfAborted();
		if (busy) return 0;
		busy = true;
		try {
			const send = createTrackerSpokeRequester({
				...link,
				store,
				transport: (request) => link.transport(request, signal)
			});
			const post = (route: string, body: object) => {
				signal.throwIfAborted();
				return send(
					{
						method: 'POST',
						pathAndQuery: '/sync/agent-controls/' + route,
						body: JSON.stringify(body)
					},
					10_000
				);
			};
			const { commands } = poll.parse(await post('poll', {}));
			const local = uniqueCommands(commands, store.node);
			for (const command of local) {
				signal.throwIfAborted();
				const status = await decide(options, command, signal);
				if (!result.parse(await post('result', { ...command, status })).accepted)
					throw new Error('Tracker control result rejected');
			}
			return local.length;
		} finally {
			busy = false;
		}
	};
}
