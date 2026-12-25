import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { handleCandidateRequest, type CandidateQueue } from './checkUnitCandidate';
import type { LocalChannelState } from './checkUnitPoolState.types';
import type { Receipt } from './checkUnitProtocol.types';
import type { unitThread } from './checkUnitThread';

async function readJsonBody(request: IncomingMessage, maxBytes = 100000): Promise<unknown> {
	let body = '';
	for await (const chunk of request) {
		body += chunk;
		if (body.length > maxBytes) throw Error('Request too large');
	}
	return body ? JSON.parse(body) : {};
}

export function localChannel(
	pool: {
		contracts: number;
		waiting: Map<string, (r: Receipt) => void>;
		queue: string[];
		candidates: CandidateQueue;
		ready: Set<number>;
		wake: Set<() => void>;
		capacity: () => number;
	},
	options: {
		slots: number;
		trial: boolean;
		ids: Set<string>;
		shots: Set<string>;
		vitest: ReturnType<typeof unitThread>;
		state: LocalChannelState;
	}
) {
	const { waiting, queue, ready, wake } = pool;
	const { slots, trial, ids, shots, vitest, state } = options;

	async function handleContracts(request: IncomingMessage, response: ServerResponse) {
		pool.contracts++;
		try {
			const names = (await readJsonBody(request)) as string[];
			if (!names.every((name) => ids.has(name))) throw Error('Unknown contract');
			return response.end(JSON.stringify(await vitest.run(names)));
		} catch {
			response.writeHead(500);
			return response.end('Vitest request failed');
		} finally {
			pool.contracts--;
		}
	}

	async function handleRepin(request: IncomingMessage, response: ServerResponse) {
		if (waiting.size + pool.contracts > 0) {
			response.writeHead(409);
			return response.end('Pool is busy');
		}
		try {
			const body = (await readJsonBody(request)) as {
				pin?: string;
				tree?: string;
				needPreview?: boolean;
			};
			if (!body.pin || !(await state.repin(body.pin, !!body.needPreview, body.tree))) {
				response.writeHead(409);
				return response.end('Pool requires restart for this revision');
			}
			return response.end(
				JSON.stringify({ ok: true, pin: state.pin, tree: state.tree, liveDev: state.liveDev })
			);
		} catch {
			response.writeHead(409);
			return response.end('Repin rejected');
		}
	}

	return createServer(async (request, response) => {
		state.touch();
		const id = request.url?.slice(1) ?? '';
		if (id === 'status')
			return response.end(
				JSON.stringify({
					pin: state.pin,
					tree: state.tree,
					uiTree: state.uiTree,
					liveDev: state.liveDev,
					slots,
					trial,
					unitReady: vitest.ready(),
					unitPid: vitest.pid,
					capacity: Math.min(slots, pool.capacity()),
					ready: ready.size,
					busy: waiting.size + pool.contracts
				})
			);
		if (id === 'shutdown' && request.method === 'POST') {
			if (waiting.size + pool.contracts > 0) {
				response.writeHead(409);
				return response.end('Pool is busy');
			}
			response.end(JSON.stringify({ ok: true }));
			setImmediate(state.shutdown);
			return;
		}
		if (id === 'repin' && request.method === 'POST') return handleRepin(request, response);
		if (id === 'contracts' && request.headers['x-commit'] === state.pin)
			return handleContracts(request, response);
		if (id === 'render-candidate' && request.method === 'POST') {
			return handleCandidateRequest(
				request,
				response,
				pool.candidates,
				() => wake.values().next().value?.(),
				Math.min(slots, pool.capacity())
			);
		}
		if (!shots.has(id) || request.headers['x-commit'] !== state.pin || waiting.has(id)) {
			response.writeHead(409);
			return response.end('Unknown, stale or duplicate unit');
		}
		waiting.set(id, (result) => response.end(JSON.stringify(result)));
		queue.push(id);
		wake.values().next().value?.();
	});
}
