import type { TrackerPersistenceService } from '../../../../src/services/projects-sessions/TrackerPersistenceService';

/** The fields one local Tracker change sets. */
export type TrackerFields = Parameters<TrackerPersistenceService['appendLocal']>[0]['fields'];
