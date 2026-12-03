// @harness-uid u_y6fc2rd2ni
import { randomUUID } from 'node:crypto';
import { TrackerBuildJobRepository } from '../../repositories/projects-sessions/TrackerBuildJobRepository';
import type { TrackerBuildJobLease } from '../../repositories/projects-sessions/TrackerBuildJobRepository.types';
import type { TrackerLocalCommit } from '../../repositories/projects-sessions/TrackerOperationRepository.types';
import type { TrackerPersistenceService } from './TrackerPersistenceService';
import type {
	TrackerBuildJob,
	TrackerBuildJobRequest
} from './tracker-build-jobs/trackerBuildJobs.types';
import { trackerBuildJob, trackerBuildJobLeaseMs } from './tracker-build-jobs/trackerBuildJobWire';
import {
	buildJobDelivery,
	buildJobFailure,
	returnToDesign,
	trackerBuildReview
} from './tracker-build-jobs/trackerBuildReview';
import type {
	TrackerFleetView,
	TrackerPlacementReservation
} from './tracker-machine-service/trackerLaunchPlacement.types';
import { trackerLaunchPlacement } from './tracker-machine-service/trackerLaunchPlacement';

import type {
	TrackerBuildJobFinish,
	TrackerBuildJobResponse
} from './TrackerBuildJobService.types';

/** Serializes approved commands on the hub and fences work using expiring, host-bound leases. */
export class TrackerBuildJobService {
	private readonly jobs: TrackerBuildJobRepository;

	constructor(
		private readonly store: TrackerPersistenceService,
		private readonly view: TrackerFleetView
	) {
		this.jobs = new TrackerBuildJobRepository(store.database);
	}

	exchange(host: string, request: TrackerBuildJobRequest) {
		return this.store.commitLocal<TrackerBuildJobResponse>(() => {
			const now = this.view.now();
			if (request.action === 'claim') return this.claim(host, now);
			const lease = this.jobs.leased(request.token, host, now);
			const item = lease && this.jobs.item(lease.item);
			const decision = item && trackerBuildReview(item);
			if (!lease || !item || decision?.vote !== lease.vote) return { result: { accepted: false } };
			if (request.action === 'renew') {
				this.jobs.renew(lease.token, now + trackerBuildJobLeaseMs);
				return { result: { accepted: true } };
			}
			const fields = finishBuildJob(item, decision, request.outcome, host);
			this.jobs.finish(lease.token);
			return { result: { accepted: true }, operation: { itemId: item.id, fields } };
		});
	}

	private claim(host: string, now: number): TrackerLocalCommit<{ job: TrackerBuildJob | null }> {
		const active = this.jobs.active(now);
		const current = reservationView(this.view, active);
		const reserved = reservedJobs(active);
		for (const item of this.jobs.candidates(now)) {
			const decision = trackerBuildReview(item);
			if (!decision || active.some((lease) => lease.item === item.id)) continue;
			if (decision.kind === 'return-design') {
				return {
					result: { job: null },
					operation: { itemId: item.id, fields: returnToDesign(item, decision) }
				};
			}
			const placed = trackerLaunchPlacement({ project: decision.project }, current, reserved, {
				job: decision.kind
			});
			if (placed?.node !== host) continue;
			const token = randomUUID();
			const attempt = (item.attempt ?? 0) + 1;
			const job = trackerBuildJob.parse({ ...decision, token, attempt });
			const lease = {
				item: item.id,
				vote: decision.vote,
				host,
				token,
				attempt,
				expires: now + trackerBuildJobLeaseMs,
				...placed.demand
			};
			if (this.jobs.reserve(lease, now)) return { result: { job } };
		}
		return { result: { job: null } };
	}
}

function reservedJobs(active: readonly TrackerBuildJobLease[]) {
	const reserved = new Map<string, TrackerPlacementReservation>();
	for (const { host, cores, ramGB } of active) {
		const previous = reserved.get(host);
		reserved.set(host, {
			cores: (previous?.cores ?? 0) + cores,
			ramGB: (previous?.ramGB ?? 0) + ramGB,
			sessions: 0
		});
	}
	return reserved;
}

function reservationView(
	view: TrackerFleetView,
	active: readonly TrackerBuildJobLease[]
): TrackerFleetView {
	const leased = new Set(active.map(({ host }) => host));
	return {
		...view,
		samples: () =>
			view
				.samples()
				.filter(
					(report) =>
						!(
							report &&
							typeof report === 'object' &&
							'node' in report &&
							typeof report.node === 'string' &&
							leased.has(report.node)
						)
				)
	};
}

function finishBuildJob(
	item: Parameters<typeof buildJobDelivery>[0],
	decision: Parameters<typeof buildJobDelivery>[1],
	outcome: TrackerBuildJobFinish['outcome'],
	host: string
) {
	const delivery =
		'artifact' in outcome ? buildJobDelivery(item, decision, outcome.artifact) : undefined;
	if (delivery)
		return { ...delivery, 'note+': `Tracker ${decision.kind} job published on ${host}.` };
	const error =
		'error' in outcome ? outcome.error : 'the command did not publish a reviewable result';
	const message = `Tracker ${decision.kind} job on ${host}: ${error}.`;
	return {
		needs_daniel: 1,
		resolved: 0,
		answer_option: null,
		chief_review: null,
		...buildJobFailure(item, message),
		'note+': message
	};
}
