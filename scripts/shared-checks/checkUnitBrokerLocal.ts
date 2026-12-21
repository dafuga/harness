import { createServer } from 'node:http';
import { handleCandidateRequest, type CandidateQueue } from './checkUnitCandidate';
import type { Receipt } from './checkUnitProtocol.types';
import type { unitThread } from './checkUnitThread';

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
		pin: string;
		trial: boolean;
		ids: Set<string>;
		shots: Set<string>;
		vitest: ReturnType<typeof unitThread>;
	}
) {
	const { waiting, queue, ready, wake } = pool;
	const { slots, pin, trial, ids, shots, vitest } = options;
	return createServer(async (request, response) => {
		const id = request.url?.slice(1) ?? '';
		if (id === 'status')
			return response.end(
				JSON.stringify({
					pin,
					slots,
					trial,
					unitReady: vitest.ready(),
					unitPid: vitest.pid,
					capacity: Math.min(slots, pool.capacity()),
					ready: ready.size,
					busy: waiting.size + pool.contracts
				})
			);
		if (id === 'contracts' && request.headers['x-commit'] === pin) {
			pool.contracts++;
			try {
				let body = '';
				for await (const chunk of request) {
					body += chunk;
					if (body.length > 100000) throw Error('Request too large');
				}
				const names = JSON.parse(body) as string[];
				if (!names.every((name) => ids.has(name))) throw Error('Unknown contract');
				return response.end(JSON.stringify(await vitest.run(names)));
			} catch {
				response.writeHead(500);
				return response.end('Vitest request failed');
			} finally {
				pool.contracts--;
			}
		}
		if (id === 'render-candidate' && request.method === 'POST') {
			return handleCandidateRequest(
				request,
				response,
				pool.candidates,
				() => wake.values().next().value?.(),
				Math.min(slots, pool.capacity())
			);
		}
		if (!shots.has(id) || request.headers['x-commit'] !== pin || waiting.has(id)) {
			response.writeHead(409);
			return response.end('Unknown, stale or duplicate unit');
		}
		waiting.set(id, (result) => response.end(JSON.stringify(result)));
		queue.push(id);
		wake.values().next().value?.();
	});
}
