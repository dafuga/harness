import type { runDesignUnits } from '../src/commands/development-tooling/factory-command/UIRefineFactory/refineMeasure';

export type Rows = Awaited<ReturnType<typeof runDesignUnits>>['rows'];
