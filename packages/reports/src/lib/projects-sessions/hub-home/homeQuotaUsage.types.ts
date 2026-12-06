// @harness-uid u_2lgq7gikub
import type {
	FleetQuotaUsageEntry,
	QuotaEscalationEvent,
	QuotaUsageWindow
} from '../../../../../../src/utils/projects-sessions/trackerQuotaUsage.types';

export interface HomeQuotaUsage {
	reports: FleetQuotaUsageEntry[];
	coverage: {
		node: string;
		state: 'recent' | 'stale' | 'unavailable';
		sources: FleetQuotaUsageEntry['usage']['sources'];
	}[];
	hour: QuotaUsageWindow;
	day: QuotaUsageWindow;
	escalations?: QuotaEscalationEvent[];
}
