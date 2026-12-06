// @harness-uid u_ecpeufu42v
import type { z } from 'zod';
import type { modelStep } from './callReport';
import type { Selection } from './stages';

export type Measurement = z.infer<typeof modelStep>;

export type ModelStep = Measurement & {
	units?: Selection[];
	retried?: boolean;
	validation?: string;
	unavailable?: string;
};
