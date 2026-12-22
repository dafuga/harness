import type { FactoryHostHandler } from '../factoryRun.types';
import { landGithubRead, landMerge } from './landFactoryActions';
import { landGraphRead, landRunUnits } from './landFactoryUnits';

/** LandFactory's own live outside actions. `git:read` is shared, so the Git family calls it. */
export const LAND_HANDLERS: Record<string, FactoryHostHandler> = {
	'github:read': landGithubRead,
	'dependency-graph:read': landGraphRead,
	'unit-engine:run': landRunUnits,
	'pull-request:merge': landMerge
};
