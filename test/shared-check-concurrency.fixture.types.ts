import type { Fixture } from './shared-checks.test.types';

export interface ConcurrencyFixture extends Fixture {
	traceDir: string;
	holdFile: string;
	commits: string[];
}
