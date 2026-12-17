import type {
	TrackerHubEnv,
	TrackerHubStore
} from '../../../models/projects-sessions/TrackerHub.types';

export interface AdminImportContext {
	env: TrackerHubEnv;
	store: TrackerHubStore;
}
