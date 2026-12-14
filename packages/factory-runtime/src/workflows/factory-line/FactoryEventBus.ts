// @harness-uid u_fnzpsmpvpq
import type { FactoryEventWaiter } from './FactoryEventBus.types';

/** Named events for one run. An event that arrives before anyone waits is kept until a step asks for it. */
export class FactoryEventBus {
	private readonly arrived = new Map<string, unknown[]>();
	private readonly waiting = new Map<string, FactoryEventWaiter[]>();

	deliver(name: string, payload?: unknown): void {
		const waiter = this.waiting.get(name)?.shift();
		if (waiter) return waiter.resolve(payload);
		const queue = this.arrived.get(name) ?? [];
		queue.push(payload);
		this.arrived.set(name, queue);
	}

	wait(name: string, signal: AbortSignal): Promise<unknown> {
		const queue = this.arrived.get(name);
		if (queue?.length) return Promise.resolve(queue.shift());
		return new Promise((resolve, reject) => {
			if (signal.aborted) return reject(signal.reason);
			const waiter: FactoryEventWaiter = { resolve };
			const list = this.waiting.get(name) ?? [];
			list.push(waiter);
			this.waiting.set(name, list);
			signal.addEventListener(
				'abort',
				() => {
					this.waiting.set(
						name,
						(this.waiting.get(name) ?? []).filter((w) => w !== waiter)
					);
					reject(signal.reason);
				},
				{ once: true }
			);
		});
	}
}
