import type { z } from 'zod';
import type { timelineSchema } from './prototypeTemporal';

export type Scenario = z.infer<typeof timelineSchema>[number];
