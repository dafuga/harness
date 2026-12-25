import type { FactoryHostHandler } from '../factoryRun.types';
import { refineCommitStyles, refineReadStyles, refineRestoreStyles } from './refineFiles';
import { refineMeasure } from './refineMeasure';
import { refineLand, refineOpenPull } from './refinePublish';

/** UIRefineFactory's own live outside actions. */
export const REFINE_HANDLERS: Record<string, FactoryHostHandler> = {
	'style-files:read': refineReadStyles,
	'style-files:commit': refineCommitStyles,
	'style-files:restore': refineRestoreStyles,
	'unit-engine:measure': (root, request) => refineMeasure(root, request),
	'pull-request:open': refineOpenPull,
	'land-factory:run': refineLand
};
