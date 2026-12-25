// @harness-uid u_whqcj6jiv3
import { setTimeout as pauseFor } from 'node:timers/promises';
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type {
	RunWavesInput,
	RunWavesSettings,
	WaveLine,
	WaveResult,
	WaveRunReply,
	WavesOutcome
} from './runWaves.types';

const schema = z.strictObject({
	atOnce: z.int().min(1).max(12),
	onFailure: z.enum(['stop-now', 'finish-wave']),
	waitForSlotsMs: z.int().min(0)
});
const askAgainMs = 1000;

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** A count that cannot be read gives no slot. */
function room(line: WaveLine) {
	try {
		const free = line.slots();
		return Number.isNaN(free) ? 0 : Math.min(line.settings.atOnce, Math.floor(free));
	} catch {
		return 0;
	}
}

/** Wait until one more may start: for a running item first, then for the computer. */
async function slotFree(line: WaveLine, running: ReadonlySet<Promise<void>>) {
	let waited = 0;
	while (!line.stop) {
		if (line.signal?.aborted) line.stop = 'cancelled';
		else if (running.size < room(line)) return true;
		else if (running.size) await Promise.race(running);
		else if (waited >= line.settings.waitForSlotsMs) line.stop = 'no-slots';
		else {
			const pause = Math.min(askAgainMs, line.settings.waitForSlotsMs - waited);
			await line.wait(pause);
			waited += pause;
		}
	}
	return false;
}

async function attempt(line: WaveLine, id: string): Promise<WaveRunReply> {
	try {
		const reply = await line.run(id, { upstream: { ...line.outputs }, signal: line.signal });
		if (reply?.status === 'passed') return reply;
		return { status: 'failed', reason: reply?.reason ?? 'Failed without a reason' };
	} catch (error) {
		return { status: 'failed', reason: reasonOf(error) };
	}
}

/** Run and save one item. Its output is held back until the whole wave is over. */
async function runItem(line: WaveLine, id: string, wave: number, passed: Map<string, unknown>) {
	const startedAt = Date.now();
	const { status, output, reason } = await attempt(line, id);
	const result: WaveResult = { id, status, wave, startedAt, finishedAt: Date.now() };
	if (reason !== undefined) result.reason = reason;
	try {
		await line.save({ ...result, output });
		if (status === 'passed') passed.set(id, output);
		else if (line.settings.onFailure === 'stop-now') line.stop ??= 'failure';
	} catch (error) {
		result.status = 'failed';
		result.reason = `Not saved: ${reasonOf(error)}`;
		line.stop ??= 'save-failed';
	}
	line.results.set(id, result);
}

async function runWave(line: WaveLine, ids: readonly string[], wave: number) {
	const running = new Set<Promise<void>>();
	const passed = new Map<string, unknown>();
	for (const id of ids) {
		if (!(await slotFree(line, running))) break;
		const item: Promise<void> = runItem(line, id, wave, passed).finally(() => running.delete(item));
		running.add(item);
	}
	await Promise.all(running);
	Object.assign(line.outputs, Object.fromEntries(passed));
	if (ids.some((id) => line.results.get(id)?.status === 'failed')) line.stop ??= 'failure';
}

/** Run items wave by wave, a limited number at once, and save after each. */
export function runWaves(settings: RunWavesSettings) {
	const checked = moduleSettings('run-waves', schema, settings);
	return async (input: RunWavesInput): Promise<WavesOutcome> => {
		const ids = input.waves.flat();
		if (new Set(ids).size !== ids.length) throw new Error('An item stands in more than one wave');
		const line: WaveLine = {
			...input,
			settings: checked,
			results: new Map(),
			outputs: {},
			wait: input.wait ?? pauseFor
		};
		for (const [wave, items] of input.waves.entries()) {
			if (line.stop) break;
			await runWave(line, items, wave);
		}
		return {
			results: ids.flatMap((id) => line.results.get(id) ?? []),
			notStarted: ids.filter((id) => !line.results.has(id)),
			...(line.stop && { stoppedBy: line.stop })
		};
	};
}
