// @harness-uid u_tr53e7vdt5
/** Lets at most `limit` holders in at once; the rest wait in arrival order. */
export class FactoryConcurrencyGate {
	private active = 0;
	private readonly queue: Array<() => void> = [];

	constructor(private readonly limit: number) {}

	async acquire(signal: AbortSignal): Promise<void> {
		if (signal.aborted) throw signal.reason;
		if (this.active < this.limit) {
			this.active += 1;
			return;
		}
		await new Promise<void>((resolve, reject) => {
			const enter = () => {
				signal.removeEventListener('abort', leave);
				resolve();
			};
			const leave = () => {
				this.queue.splice(this.queue.indexOf(enter), 1);
				reject(signal.reason);
			};
			this.queue.push(enter);
			signal.addEventListener('abort', leave, { once: true });
		});
	}

	release(): void {
		const next = this.queue.shift();
		if (next) return next();
		this.active -= 1;
	}
}
