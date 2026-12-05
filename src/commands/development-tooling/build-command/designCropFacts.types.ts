// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { cropProblem } from './designCropFacts';

export type CropProblem = z.output<typeof cropProblem>;
