// @harness-uid u_dzpgq2okz4
import { HostAdmissionReadings } from './HostAdmissionReadings';
import { HostConcurrencyService } from '../HostConcurrencyService';
import { ResourceQueueRepository } from '../resource-queue-service/ResourceQueueRepository';
import {
	moduleCheckTarget,
	resourcePressure
} from '../resource-queue-service/resource-policy/resourcePolicy';
import { resourceConfig } from '../../../utils/execution-runtimes/resourceConfig';
import { moduleTaskCheckLabel } from '../../../core/execution-runtimes/resourceTypes';
import type { HostConcurrency } from '../../../core/execution-runtimes/hostConcurrency';
import type { TrackerResourceSample } from '../../../utils/projects-sessions/trackerMachine.types';

/** Read the same host queues used at admission. Degraded telemetry must not hide the host. */
export async function hostConcurrencyTelemetry(
	sample: TrackerResourceSample
): Promise<HostConcurrency | undefined> {
	try {
		const readings = new HostAdmissionReadings();
		const { sample: read, identity } = readings;
		const controllers = new HostConcurrencyService({ sample: read, identity });
		try {
			await readings.refresh(controllers.staleOwners());
			const { sessions, reason } = controllers.status();
			return { sessions, checks: checkCounts(sample), ...(reason && { reason }) };
		} finally {
			controllers.close();
		}
	} catch {
		return undefined;
	}
}

function checkCounts({ cores, cpu_busy_pct, ram }: TrackerResourceSample) {
	const queue = new ResourceQueueRepository();
	try {
		const current = queue
			.all()
			.filter(
				({ state, label, parentId }, _index, jobs) =>
					state === 'running' &&
					label === moduleTaskCheckLabel &&
					(!parentId || jobs.some(({ id, modelTurn }) => id === parentId && modelTurn))
			).length;
		const snapshot = queue.snapshot();
		const config = resourceConfig();
		const fresh = snapshot && Date.now() - snapshot.sampledAt < config.staleSampleMs;
		let target = 0;
		if (fresh) {
			if (!resourcePressure(snapshot, config)) {
				target = moduleCheckTarget(snapshot.usableCores, snapshot.cpuAvailableCores);
			}
		} else if (ram.pressure === 'normal' && cpu_busy_pct !== null) {
			target = moduleCheckTarget(cores, cores * (1 - cpu_busy_pct / 100));
		}
		return { current, target };
	} finally {
		queue.close();
	}
}
