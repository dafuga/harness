import type {
	ModuleProjectStatus,
	ModuleStatus
} from '../../src/services/projects-sessions/module-status-service/moduleStatus.types';

export function moduleStatusProjectionFixture(asOf: string): ModuleStatus {
	const revision = 'a'.repeat(40);
	const harness: ModuleProjectStatus = {
		project: 'harness',
		main: revision,
		planRevision: revision,
		total: 2640,
		unscoped: 0,
		contracts: { written: 2543, reviewed: 50, missing: 37, exempt: 60 },
		modules: { built: 818, landed: 747, failed: 4, queued: 271, running: 1 },
		lastHour: [{ device: 'dcnuc3', built: 57 }],
		etaHours: 30.9,
		queueRevisions: ['b'.repeat(40)],
		queuesUnavailable: 0,
		unmatchedJobs: 0
	};
	const harbor: ModuleProjectStatus = {
		...harness,
		project: 'harbor',
		total: 477,
		unscoped: 10,
		contracts: { written: 477, reviewed: 0, missing: 0, exempt: 0 },
		modules: { built: 59, landed: 59, failed: null, queued: null, running: null },
		lastHour: [],
		etaHours: null,
		queueRevisions: []
	};
	return { asOf, projects: [harness, harbor] };
}
