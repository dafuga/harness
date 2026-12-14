import type {
	UiScreenshotGateTarget,
	UiScreenshotViewport
} from './factoryRunUiScreenshotProof.types';

export type UiStateRenderRequest = {
	root: string;
	outDir: string;
	target: UiScreenshotGateTarget;
	state: string;
	visualFixture: Record<string, unknown>;
	codeSha256: string;
	planSha256: string;
	planCommit?: string;
	projectId: string;
	buildId: string;
	viewports: readonly UiScreenshotViewport[];
	inputs?: Record<string, unknown>;
};

export type UiStateRenderCallback = (request: UiStateRenderRequest) => Promise<unknown> | unknown;

export type UiStatesBatchRenderRequest = {
	root: string;
	outDir: string;
	target: UiScreenshotGateTarget;
	states: Array<{ state: string; visualFixture: Record<string, unknown> }>;
	codeSha256: string;
	planSha256: string;
	planCommit?: string;
	projectId: string;
	buildId: string;
	viewports: readonly UiScreenshotViewport[];
	inputs?: Record<string, unknown>;
};

export type UiStatesBatchRenderCallback = (
	request: UiStatesBatchRenderRequest
) => Promise<unknown> | unknown;

export type UiStateCaptureInput = {
	root: string;
	outDir: string;
	targets: UiScreenshotGateTarget[];
	codeSha256: string;
	planSha256: string;
	planCommit?: string;
	projectId?: string;
	plan?: unknown;
	planStates?: string[];
	visualFixture?: unknown;
	visualFixtures?: unknown;
	testerInputs?: Record<string, unknown>;
	now?: Date;
	notBefore?: Date;
	reuseVerifiedPopulated?: boolean;
};

export type UiStateCaptureDeps = {
	renderState?: UiStateRenderCallback;
	renderStates?: UiStatesBatchRenderCallback;
};

export type VerifyCtx = {
	outDir: string;
	codeSha256: string;
	planSha256: string;
	buildId: string;
	projectId: string;
	now?: Date;
	notBefore: Date;
};

export type CaptureFailure = {
	error: unknown;
	message: string;
};
