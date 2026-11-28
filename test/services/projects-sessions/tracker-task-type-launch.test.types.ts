import type { quotaHost } from '../../support/trackerQuotaPauseFixture';

export type TrackerTaskTypeHost = ReturnType<typeof quotaHost> & { endSessions(): void };
