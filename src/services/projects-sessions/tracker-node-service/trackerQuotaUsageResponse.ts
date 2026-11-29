import { z } from 'zod';
import { trackerQuotaUsageReading } from '../../../utils/projects-sessions/trackerQuotaUsageSchema';

const reading = z.object({
	node: z.string().regex(/^[a-zA-Z0-9.-]{1,128}$/),
	quota_usage: trackerQuotaUsageReading
});

/** The loopback API exposes summaries already received through signed machine telemetry. */
export function trackerQuotaUsageResponse(samples: readonly unknown[]) {
	const reports = samples.flatMap((sample) => {
		const entry = reading.safeParse(sample).data;
		return entry ? [{ node: entry.node, usage: entry.quota_usage }] : [];
	});
	return Response.json({ reports });
}
