import type { z } from 'zod';
import type { bundleSchema, designSchema, pageSchema } from './prototypeSchema';

export type PrototypePage = z.infer<typeof pageSchema>;
export type PrototypeDesign = z.infer<typeof designSchema>;
export type PrototypeBundle = z.infer<typeof bundleSchema>;
