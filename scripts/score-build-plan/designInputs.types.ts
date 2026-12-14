// @harness-uid u_pytstqrdis
import type { z } from 'zod';
import type { design, match, review } from './designInputs';

export type Design = z.infer<typeof design>;

export type Match = z.infer<typeof match>;

export type Review = Pick<z.infer<typeof review>, 'parts' | 'needs'>;
