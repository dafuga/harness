import type { FakeClock } from './fakeClock.types';
import type { fakeDependencies } from './fakeDependencies';

export interface LaneContext {
	fakes: ReturnType<typeof fakeDependencies>;
	clock: FakeClock;
	workspace?: string;
}
