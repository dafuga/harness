// @harness-uid u_ctjkgrytpx
import { z } from 'zod';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { trackerQuotaUsageSchema } from '../../../utils/projects-sessions/trackerQuotaUsageSchema';

const reading = z.object({
	node: z.string().regex(/^[a-zA-Z0-9.-]{1,128}$/),
	quota_usage: trackerQuotaUsageSchema
});

/** The loopback API exposes summaries already received through signed machine telemetry. */
export function trackerQuotaUsageResponse(
	samples: ReturnType<NonNullable<TrackerNativeRuntimeService['fleetSamples']>>
) {
	const reports = samples.flatMap((sample) => {
		const entry = reading.safeParse(sample).data;
		return entry ? [{ node: entry.node, usage: entry.quota_usage }] : [];
	});
	return Response.json({ reports });
}
