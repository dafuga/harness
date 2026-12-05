// @harness-uid u_42sqixteuj
import { randomUUID } from 'node:crypto';
import { lstat, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { ExpectedCliError } from '../../core/errors';
import type {
	TaskRunInput,
	TaskRunner
} from '../../repositories/agents-providers/ModuleTaskRepository.types';
import type { HostSessionRequest, HostStructuredRequest } from './HostSessionAdapter.types';

const reply = z.discriminatedUnion('status', [
	z.strictObject({
		status: z.literal('completed'),
		model: z.string().trim().min(1),
		data: z.json()
	}),
	z.strictObject({ status: z.literal('failed') })
]);

/** Exchange model requests with the existing outer session on the same machine. */
export class HostSessionAdapter implements TaskRunner {
	constructor(private readonly queue: string) {}

	static configured() {
		const queue = process.env.HARNESS_HOST_SESSION_QUEUE;
		return queue ? new HostSessionAdapter(queue) : undefined;
	}

	async structured(cwd: string, request: HostStructuredRequest) {
		const timeout = AbortSignal.timeout(request.limitMs ?? 360_000);
		const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
		const answer = await this.exchange(
			{
				kind: 'structured',
				cwd,
				model: request.model,
				intelligence: request.effort,
				prompt: request.prompt,
				schema: z.toJSONSchema(request.schema, { io: 'input', target: 'draft-07' })
			},
			signal,
			request.images
		);
		return { model: answer.model, data: answer.data, costUsd: 0, usage: undefined };
	}

	async exchange(request: HostSessionRequest, signal: AbortSignal, attachments: Buffer[] = []) {
		signal.throwIfAborted();
		await checkQueue(this.queue);
		const directory = await mkdtemp(join(this.queue, 'step-'));
		try {
			const images = attachments.length
				? await writeImages(directory, attachments)
				: request.images;
			const pending = join(directory, 'pending.json');
			await writeFile(pending, JSON.stringify({ ...request, images, version: 1 }), { mode: 0o600 });
			await rename(pending, join(directory, 'request.json'));
			return await waitForReply(join(directory, 'response.json'), signal);
		} catch (error) {
			signal.throwIfAborted();
			throw error;
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	}

	async run(input: TaskRunInput) {
		const startedAt = new Date().toISOString();
		const { provider, model, intelligence, cwd, prompt, images, session, signal } = input;
		const answer = await this.exchange(
			{ kind: 'task', provider, model, intelligence, cwd, prompt, images, session },
			signal
		);
		const text = z.string().parse(answer.data);
		return {
			provider,
			model,
			intelligence,
			reportedModel: answer.model,
			text,
			sessions: [
				{
					status: 'succeeded' as const,
					sessionId: session?.resume ?? randomUUID(),
					peakContextTokens: null,
					startedAt,
					finishedAt: new Date().toISOString(),
					apiCost: {
						usd: 0,
						minimumUsd: 0,
						maximumUsd: 0,
						basis: 'unavailable' as const,
						rateCard: 'host-session',
						source: null,
						note: 'Provider subscription usage is not reported by the host session.'
					}
				}
			]
		};
	}
}

async function checkQueue(queue: string) {
	const directory = isAbsolute(queue) ? await lstat(queue) : undefined;
	if (
		!directory?.isDirectory() ||
		(directory.mode & 0o077) !== 0 ||
		directory.uid !== process.getuid?.()
	)
		throw new ExpectedCliError(
			'Host-session queue must be an absolute path to a private directory owned by this user.'
		);
}

async function writeImages(directory: string, attachments: Buffer[]) {
	return Promise.all(
		attachments.map(async (bytes, index) => {
			const name = join(directory, `image-${index}.${bytes[0] === 0xff ? 'jpg' : 'png'}`);
			await writeFile(name, bytes, { mode: 0o600 });
			return name;
		})
	);
}

async function waitForReply(path: string, signal: AbortSignal) {
	for (;;) {
		signal.throwIfAborted();
		const text = await readFile(path, { encoding: 'utf8', signal }).catch(
			(error: { code?: string }) => {
				if (error.code !== 'ENOENT') throw error;
			}
		);
		if (text !== undefined) {
			const result = reply.parse(JSON.parse(text));
			if (result.status === 'failed')
				throw new ExpectedCliError('The host session declined the model request.');
			return result;
		}
		await delay(200, undefined, { signal });
	}
}
