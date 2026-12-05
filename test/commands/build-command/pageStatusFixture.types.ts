import type { plannedPage, statusRepo } from './pageStatusFixture';

export type StatusRepo = Awaited<ReturnType<typeof statusRepo>>;

/** How a fixture receipt leaves a part. */
export type Outcome = 'pass' | 'reused' | 'fail' | 'infra' | 'none';

/** What one fixture receipt built: a published plan, its parts' ends and the page's commit. */
export interface Built {
	plan: Awaited<ReturnType<typeof plannedPage>>;
	outcomes: Record<string, Outcome>;
	landed?: string;
}
