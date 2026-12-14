// Types for real Playwright UI screenshot proof verification and publication.

export type UiScreenshotViewportName = 'desktop' | 'tablet' | 'phone';

export type UiScreenshotViewport = {
	readonly name: UiScreenshotViewportName;
	readonly width: number;
	readonly height: number;
};

export type UiScreenshotRecord = {
	targetKind: 'page' | 'component';
	targetId: string;
	target: string;
	state: string;
	viewport: string;
	width: number;
	height: number;
	path: string;
	sha256: string;
	bytes: number;
	capturedAt: string;
	capturedHost: string;
	buildId: string;
	projectId: string;
	codeSha256: string;
	planSha256: string;
};

export type UiScreenshotExpected = {
	targetId: string;
	target: string;
	codeSha256: string;
	planSha256: string;
	buildId: string;
	projectId: string;
	states?: string[];
};

export type UiScreenshotVerifyInput = {
	outDir: string;
	expected: UiScreenshotExpected[];
	now?: Date;
	notBefore?: Date;
	reusedStateKeys?: ReadonlySet<string>;
	runId?: string;
};

export type UiScreenshotPublishInput = {
	outDir: string;
	records: UiScreenshotRecord[];
	buildId: string;
	projectId: string;
	now?: Date;
	replaceSameRun?: boolean;
	runId?: string;
};

export type UiSkippedStateRecord = {
	targetId: string;
	target: string;
	state: string;
	reason:
		| 'not rendered in this state'
		| 'state owned by page (no child-distinct reach or fixtureProps)';
};

export type UiReusedStateRecord = {
	targetId: string;
	target: string;
	state: string;
	reason: 'reused verified capture from test-part-and-eye-review';
};

export type UiScreenshotPublishedIndex = {
	indexPath: string;
	entries: UiScreenshotRecord[];
	skippedStates?: UiSkippedStateRecord[];
	reusedStates?: UiReusedStateRecord[];
};

export type UiScreenshotGateTarget = {
	part: string;
	path: string;
	states?: string[];
};

export type UiScreenshotGateInput = {
	root: string;
	outDir: string;
	targets: UiScreenshotGateTarget[];
	codeSha256: string;
	planSha256: string;
	planCommit?: string;
	projectId?: string;
	planStates?: string[];
	now?: Date;
	notBefore?: Date;
	reusedStateKeys?: ReadonlySet<string>;
	runId?: string;
};
