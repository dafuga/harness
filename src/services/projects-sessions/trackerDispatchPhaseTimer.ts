// @harness-uid u_4rnjtzp6cn
/** Slow ticks name the phase that spent the 120 s budget, so a hub incident has numbers. */
export const slowDispatchTick = 30_000;

export class TrackerDispatchPhaseTimer {
	private phases: [string, number][] = [];
	private current?: { name: string; at: number };

	constructor(private readonly clock: () => number = () => Date.now()) {}

	reset(): void {
		this.phases = [];
		this.current = undefined;
	}

	async time<Result>(name: string, work: () => Promise<Result>): Promise<Result> {
		const phases = this.phases;
		const started = { name, at: this.clock() };
		this.current = started;
		try {
			return await work();
		} finally {
			phases.push([name, this.clock() - started.at]);
			if (this.current === started) this.current = undefined;
		}
	}

	total(): number {
		return this.phases.reduce((sum, [, spent]) => sum + spent, 0);
	}

	summary(): string {
		const parts = this.phases.map(([name, spent]) => `${name} ${seconds(spent)}`);
		const current = this.current;
		if (current)
			parts.push(`${current.name} still running after ${seconds(this.clock() - current.at)}`);
		return parts.join(', ');
	}
}

function seconds(milliseconds: number): string {
	return `${(milliseconds / 1000).toFixed(1)} s`;
}
