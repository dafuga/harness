// @harness-uid u_e3uynurcpc
import { TrackerMapProgressRepository } from '../../repositories/projects-sessions/TrackerMapProgressRepository';
import type {
	TrackerMapCounts,
	TrackerMapDueItem
} from '../../repositories/projects-sessions/TrackerMapProgressRepository.types';
import { trackerMapLink } from '../../utils/projects-sessions/trackerMapLink';
import type { TrackerMapLink } from '../../utils/projects-sessions/trackerMapLink.types';
import type { TrackerPersistenceService } from './TrackerPersistenceService';
import type {
	TrackerMapPollResult,
	TrackerMapProgressDependencies
} from './TrackerMapProgressService.types';
import {
	countTrackerMapTickets,
	trackerClaimedTickets
} from './tracker-map-progress-service/countTrackerMapTickets';

const defaultIntervalMs = 120_000;
const readError = 'GitHub map read failed';

/** Poll each open map-linked item's GitHub sub-issues and keep its last good ticket counts. */
export class TrackerMapProgressService {
	private readonly repository: TrackerMapProgressRepository;
	private readonly now: () => number;

	constructor(
		store: TrackerPersistenceService,
		private readonly dependencies: TrackerMapProgressDependencies
	) {
		this.repository = new TrackerMapProgressRepository(store.database);
		this.now = dependencies.now ?? Date.now;
	}

	async tick(signal: AbortSignal): Promise<TrackerMapPollResult> {
		const result = { polled: 0, failed: 0 };
		if (!this.dependencies.active()) return result;
		const interval = this.dependencies.intervalMs ?? defaultIntervalMs;
		const reads = new Map<string, Promise<TrackerMapCounts>>();
		for (const item of this.repository.due(this.now(), interval)) {
			signal.throwIfAborted();
			const ok = await this.pollItem(item, reads, signal);
			result[ok ? 'polled' : 'failed']++;
		}
		return result;
	}

	/** Items sharing one map share its read, so each map costs one GitHub request per tick. */
	private async pollItem(
		item: TrackerMapDueItem,
		reads: Map<string, Promise<TrackerMapCounts>>,
		signal: AbortSignal
	): Promise<boolean> {
		const link = trackerMapLink(item.map);
		const started = this.now();
		if (!link) {
			this.repository.saveFailure(item.id, item.map, 'Map is not a GitHub issue URL', started);
			return false;
		}
		try {
			const read = reads.get(link.url) ?? this.read(link, signal);
			reads.set(link.url, read);
			this.repository.saveCounts(item.id, link.url, await read, started);
			return true;
		} catch (error) {
			signal.throwIfAborted();
			this.repository.saveFailure(item.id, link.url, failure(error), started);
			return false;
		}
	}

	private async read(link: TrackerMapLink, signal: AbortSignal): Promise<TrackerMapCounts> {
		const tickets = await this.dependencies.readTickets(link, signal);
		const claimed = trackerClaimedTickets(this.repository.claimRows(link), link);
		return countTrackerMapTickets(tickets, claimed, new Date(this.now()).toISOString());
	}
}

function failure(error: unknown): string {
	const status = (error as { status?: unknown } | null)?.status;
	return typeof status === 'number' ? `${readError} (HTTP ${status})` : readError;
}
