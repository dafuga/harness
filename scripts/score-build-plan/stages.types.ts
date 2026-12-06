// @harness-uid u_hshfxy4kyl
import type { comparePlans } from './compare';
import type { Row } from './inputs';

export type Pair = { reference?: Row; generated?: Row };

export type Score = ReturnType<typeof comparePlans>;

export type Scope = 'data' | 'main' | 'shared';

export interface Selection {
	id: string;
	status: string;
}
