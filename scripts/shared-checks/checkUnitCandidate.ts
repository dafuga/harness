import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';

const MAX_CANDIDATE_BYTES = 8 * 1024 * 1024;

const candidateCropSchema = z.object({
	id: z.string().min(1).max(160),
	kind: z.enum(['page', 'component']),
	part: z.string().min(1).max(120),
	state: z.string().min(1).max(80),
	viewport: z.enum(['phone', 'desktop'])
});

export const candidateRenderRequestSchema = z.object({
	part: z.string().min(1).max(120),
	modules: z.array(z.tuple([z.string(), z.string()])).min(1),
	crops: z.array(candidateCropSchema).min(1)
});

export interface CandidateRenderJob {
	kind: 'candidate';
	id: string;
	part: string;
	modules: Array<[string, string]>;
	crops: Array<z.infer<typeof candidateCropSchema>>;
}

export interface CandidateRenderShot {
	cropId: string;
	state: string;
	viewport: 'phone' | 'desktop';
	width: number;
	height: number;
	bytes: string;
	domTexts?: Array<{ text: string; x: number; y: number; width: number; height: number }>;
}

export interface CandidateRenderResult {
	id: string;
	shots?: CandidateRenderShot[];
	error?: string;
	elapsedMs: number;
}

export interface CandidateQueue {
	pending: CandidateRenderJob[];
	waiting: Map<string, (result: CandidateRenderResult) => void>;
}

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
	wake: () => void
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
		const result = await new Promise<CandidateRenderResult>((resolve) => {
			queue.waiting.set(job.id, resolve);
			queue.pending.push(job);
			wake();
		});
		response.writeHead(result.error ? 422 : 200, { 'content-type': 'application/json' });
		response.end(JSON.stringify(result));
	} catch (error) {
		response.writeHead(400);
		response.end(error instanceof Error ? error.message : 'Invalid candidate render request');
	}
}
