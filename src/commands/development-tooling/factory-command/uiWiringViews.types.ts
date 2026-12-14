// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { z } from 'zod';
import type { wiring } from './uiWiringPlan';

export type ViewViewport = 'desktop' | 'tablet' | 'phone';

export interface CalloutBox {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface AnnotatedCallout {
	index: number;
	kind: 'action' | 'field' | 'route';
	label: string;
	selector: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	route?: string;
	apiRequest?: string;
	missing: boolean;
	matchedText?: string;
	box: CalloutBox;
}

export interface UnmatchedCallout {
	kind: 'action' | 'field' | 'route';
	label: string;
	selector: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	route?: string;
	apiRequest?: string;
	missing: boolean;
}

export interface AnnotatedView {
	id: string;
	scope: 'page' | 'component';
	title: string;
	component?: string;
	viewport: ViewViewport;
	width: number;
	height: number;
	imageDataUri: string;
	callouts: AnnotatedCallout[];
	unmatched?: UnmatchedCallout[];
	obstacles?: CalloutBox[];
}

export interface StateThumbnail {
	name: string;
	imageDataUri: string;
	width: number;
	height: number;
	viewport?: ViewViewport;
}

export interface DesignArtboardSource {
	name: string;
	html: string;
	viewport?: ViewViewport;
	width?: number;
	height?: number;
	component?: string;
	state?: string;
}

export type WiringBinding = z.infer<typeof wiring>['bindings'][number];
export type PlanState = z.infer<typeof wiring>['states'][number];

export interface MeasureResult {
	matched: Array<{ bindingIndex: number; box: CalloutBox; matchedText?: string }>;
	unmatched: number[];
}

export interface CaptureOutput {
	views: AnnotatedView[];
	stateThumbnails: StateThumbnail[];
}

export interface CropContext {
	page: Page;
	bindings: WiringBinding[];
	measured: MeasureResult;
	dims: { width: number; height: number };
	viewport: ViewViewport;
	compBoards: DesignArtboardSource[];
	obstacles: CalloutBox[];
}
