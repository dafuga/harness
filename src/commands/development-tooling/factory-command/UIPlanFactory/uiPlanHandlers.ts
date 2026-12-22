import type { FactoryHostHandler } from '../factoryRun.types';
import { readCropData, writeCropData } from './cropData';
import { readWiringFiles, writeWiringFiles } from './wiringFiles';

/** UIPlanFactory's own live outside actions. */
export const UI_PLAN_HANDLERS: Record<string, FactoryHostHandler> = {
	'crop-data:read': readCropData,
	'crop-data:write': writeCropData,
	'wiring-files:read': readWiringFiles,
	'wiring-files:write': writeWiringFiles
};

/** The general actions behind the names UIPlanFactory's design uses. */
export const UI_PLAN_ALIASES: Record<string, [string, string]> = {
	'tracker.read-review': ['tracker', 'read-item'],
	'filesystem.read-design-manifest': ['fs', 'read'],
	'playwright.launch': ['render', 'capture'],
	'filesystem.write-plan': ['fs', 'write'],
	'git.commit': ['git', 'commit'],
	'git.push-registry': ['git', 'push'],
	'git.push-build-plans': ['git', 'push'],
	'tracker.flag-review': ['tracker', 'comment']
};
