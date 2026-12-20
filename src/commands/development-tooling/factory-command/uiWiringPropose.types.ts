// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { proposal } from './uiWiringPlan';

export type Binding = z.infer<typeof proposal>['bindings'][number];
