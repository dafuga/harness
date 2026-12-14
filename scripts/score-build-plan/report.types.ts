// @harness-uid u_i4ap2b2tbk
import type { comparePlans } from './compare';
import type { Row } from './inputs';

export type Pair = { reference?: Row; generated?: Row };

export type Score = ReturnType<typeof comparePlans>;
