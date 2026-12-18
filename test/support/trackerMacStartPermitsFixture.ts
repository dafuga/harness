import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { expect } from 'vitest';
import { TrackerSyncAuthService } from '../../src/services/networking-security/TrackerSyncAuthService';
import type { TrackerSpokeRequest } from '../../src/services/projects-sessions/TrackerSpokeSyncService.types';
import type { LeaseRow, RelayRequest, RelayState } from './trackerMacStartPermitsFixture.types';

const secret = 'mock-primary-mac-secret-01234567';
const dbId = 'mock-e2e-mac-starts';

function commitMockReceipt(receipts: Map<string, string>, entry: RelayRequest, generation: number) {
	const dueKey = JSON.stringify(['due', entry.id, entry.token]);
	const assigned = JSON.stringify([generation, entry.peer]);
	if (entry.scope === 'due') {
		if (receipts.has(dueKey)) return false;
		receipts.set(dueKey, assigned);
		return true;
	}
	const startKey = JSON.stringify(['start', entry.id, entry.token]);
	const dueOwner = receipts.get(dueKey);
	if ((dueOwner !== undefined && dueOwner !== assigned) || receipts.has(startKey)) return false;
	receipts.set(startKey, entry.peer);
	return true;
}

function handleFence(
	rows: Map<string, LeaseRow>,
	now: () => number,
	input: Record<string, unknown>
) {
	const job = String(input.job);
	const row = rows.get(job) ?? { owner: '', generation: 0, expiresAt: 0 };
	const ok =
		input.action === 'acquire' &&
		input.db_id === dbId &&
		input.cursor === 0 &&
		input.generation === row.generation &&
		row.expiresAt <= now();
	if (ok) {
		row.owner = String(input.owner);
		row.generation += 1;
		row.expiresAt = now() + 30_000;
		rows.set(job, row);
	}
	return { allowed: ok, ...row };
}

function handleResult(state: RelayState, now: () => number, input: Record<string, unknown>) {
	const row = state.rows.get('starts');
	const entry = state.pending.get(String(input.operation));
	const active =
		row &&
		row.owner === input.owner &&
		row.generation === input.generation &&
		row.expiresAt > now();
	if (!active || !entry) return { accepted: false, allowed: false, reason: 'stale' };
	state.pending.delete(entry.operation);
	const granted =
		input.allowed === true && commitMockReceipt(state.receipts, entry, row.generation);
	entry.resolve(granted);
	return { accepted: true, allowed: granted };
}

async function handlePoll(state: RelayState, input: Record<string, unknown>, signal?: AbortSignal) {
	const row = state.rows.get('starts');
	if (!row || row.owner !== input.owner || row.generation !== input.generation)
		return { active: false, requests: [] };
	if (state.pending.size === 0) {
		await new Promise<void>((resolve) => {
			state.wake = resolve;
			signal?.addEventListener('abort', () => resolve(), { once: true });
		});
		state.wake = undefined;
	}
	const requests = [...state.pending.values()].map(({ resolve: _r, ...item }) => item);
	return { active: !signal?.aborted, requests };
}

async function handleSync(state: RelayState, path: string, signal?: AbortSignal) {
	if (path === '/sync/push') return { ok: true, db_id: dbId };
	if (!state.firstPull && signal) {
		await once(signal, 'abort');
		throw signal.reason;
	}
	state.firstPull = false;
	return { db_id: dbId, hub: 'mock-hub', ops: [], max: 0, last: 0 };
}

export function mockRelayHub(now: () => number) {
	const auth = new TrackerSyncAuthService(secret);
	const state: RelayState = {
		rows: new Map(),
		receipts: new Map(),
		pending: new Map(),
		firstPull: true
	};
	const transport = async (request: TrackerSpokeRequest, signal?: AbortSignal) => {
		expect(auth.verify(request, request.headers.authorization, now())).toBe(true);
		const input = request.body ? (JSON.parse(request.body) as Record<string, unknown>) : {};
		if (request.pathAndQuery === '/sync/job-fence') return handleFence(state.rows, now, input);
		if (request.pathAndQuery === '/sync/starts/result') return handleResult(state, now, input);
		if (request.pathAndQuery === '/sync/starts/poll') return handlePoll(state, input, signal);
		return handleSync(state, request.pathAndQuery, signal);
	};
	const requestPermit = (scope: 'due' | 'automatic', id: string, token: string, peer: string) => {
		const row = state.rows.get('starts');
		if (!row || row.expiresAt <= now()) return Promise.resolve(false);
		const key = JSON.stringify([scope === 'due' ? 'due' : 'start', id, token]);
		const dueOwner = state.receipts.get(JSON.stringify(['due', id, token]));
		const wrongDue =
			scope === 'automatic' &&
			dueOwner !== undefined &&
			dueOwner !== JSON.stringify([row.generation, peer]);
		if (state.receipts.has(key) || wrongDue) return Promise.resolve(false);
		return new Promise<boolean>((resolve) => {
			const operation = randomUUID();
			state.pending.set(operation, { operation, scope, id, token, peer, resolve });
			state.wake?.();
		});
	};
	return { link: { secret, nodeScoped: true, pullWaitSeconds: 0, transport, now }, requestPermit };
}
