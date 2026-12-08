import type { FactoryClock } from '../../../src/workflows/factory-line/FactoryLineRunner.types';
import type { FakeClockTimer } from './fakeClock.types';
import { flush } from './lineSpec';

/** A manual clock: time moves only when a test calls advance(). */
export class FakeClock implements FactoryClock {
	private time = 0;
	private timers: FakeClockTimer[] = [];

	now(): number {
		return this.time;
	}

	sleep(ms: number, signal?: AbortSignal): Promise<void> {
		return new Promise((resolve, reject) => {
			const timer = { at: this.time + ms, resolve };
			this.timers.push(timer);
			signal?.addEventListener('abort', () => {
				this.timers = this.timers.filter((t) => t !== timer);
				reject(signal.reason);
			});
		});
	}

	pending(): number {
		return this.timers.length;
	}

	/** Moves time forward one due timer at a time, letting the line react between timers. */
	async advance(ms: number): Promise<void> {
		const end = this.time + ms;
		await flush();
		for (;;) {
			const due = this.timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
			if (!due) break;
			this.timers = this.timers.filter((t) => t !== due);
			this.time = due.at;
			due.resolve();
			await flush();
		}
		this.time = end;
		await flush();
	}
}
