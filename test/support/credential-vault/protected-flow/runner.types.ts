import type { isolatedFlow } from './fixture';

export type Fixture = Awaited<ReturnType<typeof isolatedFlow>>;
