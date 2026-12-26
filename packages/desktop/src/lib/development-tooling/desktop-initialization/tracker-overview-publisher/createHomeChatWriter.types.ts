import type { TrackerSources } from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker.types';

export type Item = TrackerSources['items'][number];

export type Completion = { id: string; before: string; after: string };
