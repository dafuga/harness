// @harness-uid u_gs5pnxnxt4
export type DesignTier = 'variant' | 'page' | 'core';

export interface DesignRouteChoice {
	tier: DesignTier;
	spec: string;
	retry: string[];
	label: string;
}
