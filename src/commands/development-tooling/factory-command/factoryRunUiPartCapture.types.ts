import type { verifyPageContent } from './factoryRunUiPageProof';
import type { ViewportDesignSpecs } from './factoryRunUiDesignSpecs';
import type { UiStateReach } from './factoryRunUiStateReach';
import type { UiFilterRule } from './uiWiringFilterRules';

export type CapturedUiPartShot = {
	width: number;
	height: number;
	bytes: Buffer;
	sha256: string;
	fullPage?: { width: number; height: number; bytes: Buffer; sha256: string };
};

export type UiPartSaveProof = {
	target: string;
	part: string;
	planSha256?: string;
	codeSha256?: string;
	rowSha256?: string;
	state?: string;
	buildId?: string;
	projectId?: string;
	capturedAt?: string;
	capturedHost?: string;
};

export type ObserveUiPartOptions = {
	fixture: boolean;
	mount?: Parameters<typeof verifyPageContent>[3];
	state: string;
	allowEmpty?: boolean;
	onViewport?: (vp: string) => void;
	designSpecs?: ViewportDesignSpecs;
	reach?: UiStateReach;
	filterRule?: UiFilterRule;
	filterRules?: readonly UiFilterRule[];
};

export type InspectedUiPartMatch = {
	part: string | null;
	visible: boolean;
	meaningful: boolean;
	fits: boolean;
	el: string;
	box: string;
	scroll: string;
	textLen: number;
};
