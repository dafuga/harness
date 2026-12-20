import type { hubSnapshot } from './designHubSnapshot';

export type Snapshot = NonNullable<ReturnType<typeof hubSnapshot>>;
