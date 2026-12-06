// @harness-uid u_sxw7bwjvsf
import type { z } from 'zod';
import type { rect } from './inputs';
import type { ModelStep } from './callReport';

export type Rect = z.infer<typeof rect>;

export interface Row {
	id: string;
	name: string;
	status: string;
	ownership?: string;
	usedBy: string[];
	rect?: Rect;
}

export interface Page {
	name: string;
	target: string;
	sourceRevision: string;
	buildRevision: string;
	artboard: string;
	artboardBlob: string;
	steps?: ModelStep[];
	parts: Row[];
	data: Row[];
}
