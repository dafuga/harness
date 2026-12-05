// @harness-uid u_bl6xl2h4a3
import type { z } from 'zod';
import type { trackerCheckWaitReports } from '../../../utils/projects-sessions/trackerMachineWait';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { trackerMachineSample } from './trackerFleetSampleSchema';

export type WaitRuntime = Pick<
	TrackerNativeRuntimeService,
	'role' | 'store' | 'dispatch' | 'fleetSamples' | 'machines' | 'now'
>;
export type Sample = z.infer<typeof trackerMachineSample>;
export type Evidence = {
	local: string;
	samples: ReadonlyMap<string, Sample>;
	checks: z.infer<typeof trackerCheckWaitReports>;
	resourceHold: (host: string) => string | null;
};
