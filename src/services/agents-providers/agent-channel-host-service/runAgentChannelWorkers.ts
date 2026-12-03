// @harness-uid u_artw43r5uj
import { setTimeout as wait } from 'node:timers/promises';
import type { AgentChannelWorker } from './runAgentChannelWorkers.types';

export async function runAgentChannelWorkers(
	signal: AbortSignal,
	log: (message: string) => void,
	workers: readonly AgentChannelWorker[]
): Promise<void> {
	await Promise.all(workers.map((worker) => restartChannelWorker(worker, signal, log)));
}

async function restartChannelWorker(
	worker: AgentChannelWorker,
	signal: AbortSignal,
	log: (message: string) => void
): Promise<void> {
	while (!signal.aborted) {
		let delay = 1000;
		try {
			const didWork = await worker(signal);
			if (didWork === true) continue;
		} catch {
			if (signal.aborted) return;
			delay = 5000;
			log('Agent channel worker retry');
		}
		await wait(delay, undefined, { signal }).catch(() => undefined);
	}
}
