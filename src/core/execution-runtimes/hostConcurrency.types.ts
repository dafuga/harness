// @harness-uid u_n4alnymclf
import type { z } from 'zod';
import type { hostConcurrencySchema } from './hostConcurrency';

export type HostConcurrency = z.infer<typeof hostConcurrencySchema>;
