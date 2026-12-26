// @harness-uid u_kw7hf3onif
import type { Browser } from '@playwright/test';
import type { z } from 'zod';
import type { wiring } from './uiWiringPlan';
import type { DesignArtboardSource } from './uiWiringViews.types';

export interface CaptureTarget {
	plan: z.infer<typeof wiring>;
	pageBoards: DesignArtboardSource[];
	compBoards: DesignArtboardSource[];
	comps: string[];
	isComp: boolean;
}

export type BrowserProvider = () => Promise<Browser>;
