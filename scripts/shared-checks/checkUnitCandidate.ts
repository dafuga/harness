import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import type {
	CandidateQueue,
	CandidateRenderJob,
	CandidateRenderResult,
	CandidateRenderShot
} from './checkUnitCandidate.types';

export type { CandidateQueue, CandidateRenderJob, CandidateRenderResult, CandidateRenderShot };

const MAX_CANDIDATE_BYTES = 8 * 1024 * 1024;

const candidateCropSchema = z.object({
	id: z.string().min(1).max(160),
	kind: z.enum(['page', 'component']),
	part: z.string().min(1).max(120),
	state: z.string().min(1).max(80),
	viewport: z.enum(['phone', 'tablet', 'desktop'])
});

export const candidateRenderRequestSchema = z.object({
	part: z.string().min(1).max(120),
	modules: z.array(z.tuple([z.string(), z.string()])).min(1),
	crops: z.array(candidateCropSchema).min(1)
});

export function createCandidateQueue(): CandidateQueue {
	return { pending: [], waiting: new Map() };
}

export function settleCandidateResult(
	queue: CandidateQueue,
	result: CandidateRenderResult | undefined
): boolean {
	if (!result) return false;
	const resolve = queue.waiting.get(result.id);
	if (!resolve) return false;
	queue.waiting.delete(result.id);
	resolve(result);
	return true;
}

export function takeNextPoolWork(
	queue: string[],
	candidates: CandidateQueue,
	busy: Map<number, string>,
	index: number
): string {
	const cand = candidates.pending.shift();
	if (cand) {
		busy.set(index, cand.id);
		return JSON.stringify(cand);
	}
	const id = queue.shift();
	if (id) {
		busy.set(index, id);
		return id;
	}
	return '';
}

export async function handleCandidateRequest(
	request: IncomingMessage,
	response: ServerResponse,
	queue: CandidateQueue,
	wake: () => void,
	slots = 1
): Promise<void> {
	try {
		const chunks: Buffer[] = [];
		let size = 0;
		for await (const chunk of request) {
			const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
			size += buf.length;
			if (size > MAX_CANDIDATE_BYTES) {
				response.writeHead(413);
				response.end('Candidate payload too large');
				return;
			}
			chunks.push(buf);
		}
		const parsed = candidateRenderRequestSchema.parse(
			JSON.parse(Buffer.concat(chunks).toString('utf8'))
		);
		const job: CandidateRenderJob = {
			kind: 'candidate',
			id: 'cand-' + randomUUID(),
			...parsed
		};
		const result = await queueRender(job, queue, wake, slots);
		response.writeHead(result.error ? 422 : 200, { 'content-type': 'application/json' });
		response.end(JSON.stringify(result));
	} catch (error) {
		response.writeHead(400);
		response.end(error instanceof Error ? error.message : 'Invalid candidate render request');
	}
}

// Send the bundle once per available worker, keeping each slice in crop order.
async function queueRender(
	job: CandidateRenderJob,
	queue: CandidateQueue,
	wake: () => void,
	slots: number
): Promise<CandidateRenderResult> {
	const start = performance.now();
	const count = Math.max(1, Math.min(job.crops.length, slots));
	const jobs = Array.from({ length: count }, (_, i) => ({
		...job,
		id: job.id + '-' + i,
		crops: job.crops.slice(
			Math.floor((i * job.crops.length) / count),
			Math.floor(((i + 1) * job.crops.length) / count)
		)
	}));
	const results = await Promise.all(
		jobs.map(
			(slice) =>
				new Promise<CandidateRenderResult>((resolve) => {
					queue.waiting.set(slice.id, resolve);
					queue.pending.push(slice);
					wake();
				})
		)
	);
	const elapsedMs = Math.round(performance.now() - start);
	const error = results.find((r) => r.error)?.error;
	if (error) return { id: job.id, error, elapsedMs };
	const shots = results.flatMap((r) => r.shots ?? []);
	if (shots.length !== job.crops.length || shots.some((s, i) => s.cropId !== job.crops[i]!.id))
		return { id: job.id, error: 'Incomplete candidate render', elapsedMs };
	return { id: job.id, shots, elapsedMs };
}
