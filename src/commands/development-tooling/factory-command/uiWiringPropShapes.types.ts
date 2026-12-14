import type { z } from 'zod';
import type { wiring } from './uiWiringPlan';

export type FieldKind = 'scalar' | 'array' | 'object';

export interface FieldPropShape {
	component: string;
	prop: string;
	kind: FieldKind;
	typeName?: string;
	fields: Array<{ name: string; type?: string }>;
}

export type WiringPlan = z.infer<typeof wiring>;
export type WiringBinding = WiringPlan['bindings'][number];
