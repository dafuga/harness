import type { z } from 'zod';
import type { mutation } from './access';
export type Route = z.infer<typeof mutation> & { serverClick: string; serverChange: string };
