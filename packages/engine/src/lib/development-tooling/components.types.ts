import type { z } from 'zod';
import type { change } from './components';
export type ComponentChange = z.infer<typeof change>;
