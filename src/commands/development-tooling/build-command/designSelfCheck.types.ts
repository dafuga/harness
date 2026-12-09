// @harness-uid u_kw7hf3onif
import type { Browser } from '@playwright/test';
import type { ArtboardTheme } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import type { DrawSession } from './designReferenceDrawing.types';
import type { BoardSnapshot } from './designSelfCheckDefects.types';

export interface SelfCheckAsk {
	session: DrawSession;
	browser: Browser;
	service: DesignCanvasService;
	root?: string;
	canvas: string;
	target: string;
	round: number;
	hasReferences?: boolean;
	priorArtboards?: Partial<Record<ReferenceLayout, string>>;
	reworkFeedback?: string;
}

/** One render of one artboard in one theme. */
export interface Rendered {
	artboard: string;
	theme: ArtboardTheme;
	path: string;
	bytes: Buffer;
	sha256: string;
	width: number;
	height: number;
	bgLuma?: number;
	imgLuma?: number;
	darkOnly?: boolean;
}

export interface DesignProblem {
	artboard: string;
	theme?: string;
	problem: string;
}

export interface CheckRound {
	round: number;
	problems: DesignProblem[];
	pictures: string[];
	sheet?: string;
	snapshots?: BoardSnapshot[];
}
