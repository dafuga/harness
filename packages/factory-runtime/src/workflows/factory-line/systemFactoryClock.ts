// @harness-uid u_ntdlnwqc7j
import type { FactoryClock } from './FactoryLineRunner.types';

/** The real clock: Date.now and the global setTimeout (never node:timers, so fake timers reach it). */
export const systemFactoryClock: FactoryClock = {
	now: () => Date.now(),
	sleep: (ms, signal) =>
		new Promise<void>((resolve, reject) => {
			if (signal?.aborted) return reject(signal.reason);
			const timer = globalThis.setTimeout(() => {
				signal?.removeEventListener('abort', stop);
				resolve();
			}, ms);
			const stop = () => {
				globalThis.clearTimeout(timer);
				reject(signal?.reason);
			};
			signal?.addEventListener('abort', stop, { once: true });
		})
};
