// @harness-uid u_cyppg6fotj
import { randomUUID } from 'node:crypto';
import { clearInterval, setInterval } from 'node:timers';
import type { ProcessFacts } from '../../utils/agents-providers/agentLiveness';
import { resourceHome } from '../../utils/execution-runtimes/resourceConfig';
import { hostAdmissionInterval, readHostAdmission } from './host-concurrency-service/hostAdmission';
import { HostConcurrencyRepository } from './resource-queue-service/HostConcurrencyRepository';
import type {
	HostAdmissionSample,
	HostConcurrencyState
} from './resource-queue-service/HostConcurrencyRepository.types';

const presenceTimeout = 120_000;

/** Coordinates model-worker starts while keeping CPU-heavy checks in the resource queue. */
export class HostConcurrencyService {
	private readonly repository: HostConcurrencyRepository;
	private readonly now: () => number;

	/** A worker passes blocking readers; a server passes HostAdmissionReadings, refreshed ahead. */
	constructor(
		private readonly options: {
			sample: () => HostAdmissionSample;
			identity: { find(pid: number): ProcessFacts };
			home?: string;
			now?: () => number;
		}
	) {
		this.now = options.now ?? Date.now;
		this.repository = new HostConcurrencyRepository(options.home ?? resourceHome());
	}

	launcher(count: number, reserve = false) {
		const now = this.now();
		return this.repository.update((state) => {
			state.launcher = { count, at: now };
			const capacity = this.capacity(state, now);
			const admitted = reserve && capacity.freeSlots > 0;
			if (admitted) state.lastAdmission = now;
			return { ...capacity, freeSlots: admitted ? 0 : capacity.freeSlots, admitted };
		});
	}

	tryModule(): (() => void) | null {
		const now = this.now();
		const id = randomUUID();
		const pid = process.pid;
		const admitted = this.repository.update((state) => {
			if (!this.capacity(state, now).freeSlots) return false;
			const { startedAt } = this.options.identity.find(pid);
			if (!startedAt) return false;
			state.modules[id] = { pid, startedAt, at: now };
			state.lastAdmission = now;
			return true;
		});
		if (!admitted) return null;
		const timer = setInterval(() => this.renew(id), hostAdmissionInterval).unref();
		return () => {
			clearInterval(timer);
			this.repository.update((state) => delete state.modules[id]);
		};
	}

	status() {
		return this.repository.update((state) => this.capacity(state, this.now()));
	}

	/** Worker owners whose heartbeat is old enough that admission will ask whether they still run. */
	staleOwners(): number[] {
		const now = this.now();
		return this.repository.update(({ modules }) =>
			Object.values(modules)
				.filter((owner) => now - owner.at > presenceTimeout)
				.map((owner) => owner.pid)
		);
	}

	close(): void {
		this.repository.close();
	}

	private renew(id: string): void {
		try {
			this.repository.update(({ modules }) => {
				if (modules[id]) modules[id].at = this.now();
			});
		} catch {
			// A failed heartbeat does not revoke a worker that is still running.
		}
	}

	private capacity(state: HostConcurrencyState, now: number) {
		if (state.launcher && now - state.launcher.at > presenceTimeout) delete state.launcher;
		for (const [id, owner] of Object.entries(state.modules)) {
			if (now - owner.at <= presenceTimeout) continue;
			const identity = this.options.identity.find(owner.pid);
			if (
				identity.exists === false ||
				(identity.startedAt && identity.startedAt !== owner.startedAt)
			)
				delete state.modules[id];
		}
		return readHostAdmission(state, now, this.options.sample);
	}
}
