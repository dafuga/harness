// @harness-uid u_kw7hf3onif
import type { DesignBox } from './buildPartRows.types';
import type { ElementLooks } from './designLook.types';
import type { ThemeName } from './designSizes';

export interface CapturedLooks {
	looks: ElementLooks;
	tokens: Record<string, string>;
	count: number;
}

export interface StoredPlanLooks {
	looks: ElementLooks;
	tokens: Record<string, string>;
	viewport: { width: number; height: number };
	count: number;
	blob: string;
	scheme: string;
}

export interface SavePlanLooksMeta {
	blob: string;
	viewport: { width: number; height: number };
	theme: ThemeName;
	elements: { id: string; rect: DesignBox }[];
}
