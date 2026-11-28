// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

export type TrackerTaskTableStore = Pick<TrackerPersistenceService, 'getMeta' | 'writeMeta'>;
