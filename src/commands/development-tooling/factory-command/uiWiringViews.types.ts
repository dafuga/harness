// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { z } from 'zod';
import type { wiring } from './uiWiringPlan';

const rLabel = z.string().trim().min(1).max(240);
const rIdent = z
	.string()
	.regex(/^[A-Za-z_$][\w$]{0,79}$/)
	.refine((s) => !['constructor', 'prototype', '__proto__'].includes(s));
const rComp = z
	.string()
	.regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/);
const rSha = z.string().regex(/^[a-f0-9]{64}$/);

export const responsibilitiesSchema = z.strictObject({
	page: z.strictObject({
		component: rComp,
		owns: z.array(rLabel).max(50),
		navigation: z
			.array(
				z.strictObject({
					selector: rLabel,
					label: rLabel,
					target: rLabel.optional(),
					kind: z.enum(['back', 'route', 'overlay', 'local'])
				})
			)
			.max(50),
		childComponents: z.array(rComp).max(50),
		approvalRequired: z.boolean()
	}),
	components: z
		.array(
			z.strictObject({
				name: rLabel,
				component: rComp,
				decision: z.enum(['reuse', 'new', 'adapt']),
				reusedFrom: rLabel.optional(),
				inputs: z.array(rLabel).max(100),
				outputs: z.array(rLabel).max(100),
				actions: z.array(rLabel).max(100).optional(),
				uiOnlyControls: z
					.array(
						z.strictObject({
							selector: rLabel,
							label: rLabel,
							prop: rIdent.optional(),
							kind: z.enum(['formatting', 'navigation', 'local-state']),
							helperOrOwner: rLabel.optional(),
							rawInputs: z.array(rLabel).max(20).optional()
						})
					)
					.max(100),
				states: z.array(rLabel).max(40),
				approvalRequired: z.boolean()
			})
		)
		.max(200),
	factories: z
		.array(
			z.strictObject({
				name: rLabel,
				purpose: rLabel.optional(),
				status: z.enum(['verified', 'proposed-split', 'proposed-missing']),
				multipleUses: z.boolean(),
				uses: z.array(rLabel).max(100),
				steps: z
					.array(
						z.strictObject({
							id: rLabel,
							role: rLabel,
							inputs: z.array(rLabel).max(50),
							outputs: z.array(rLabel).max(50)
						})
					)
					.max(100),
				bindingRefs: z.array(rLabel).max(200),
				approvalRequired: z.boolean()
			})
		)
		.max(200),
	ownership: z
		.array(
			z.strictObject({
				selector: rLabel,
				label: rLabel,
				component: rComp,
				prop: rIdent.optional(),
				category: z.enum([
					'verified-business',
					'proposed-missing-owner',
					'ui-only-formatting',
					'ui-only-local-control',
					'unresolved'
				]),
				factory: rLabel.optional(),
				step: rLabel.optional(),
				port: rLabel.optional(),
				formattingHelper: rLabel.optional(),
				rawInputs: z.array(rLabel).max(20).optional(),
				moduleSha256: rSha.nullable().optional(),
				definitionSha256: rSha.nullable().optional(),
				nonvisual: z.boolean().optional(),
				reason: rLabel.optional()
			})
		)
		.max(500),
	approvals: z
		.array(
			z.strictObject({
				kind: z.enum(['page', 'component', 'factory']),
				target: rLabel,
				status: z.literal('required'),
				reason: rLabel
			})
		)
		.max(200)
});

export type Responsibilities = z.infer<typeof responsibilitiesSchema>;

export type ViewViewport = 'desktop' | 'tablet' | 'phone';

export interface CalloutBox {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface AnnotatedCallout {
	index: number;
	kind: 'action' | 'field';
	label: string;
	selector: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	missing: boolean;
	box: CalloutBox;
}

export interface UnmatchedCallout {
	kind: 'action' | 'field';
	label: string;
	selector: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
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
	matched: Array<{ bindingIndex: number; box: CalloutBox }>;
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
}
