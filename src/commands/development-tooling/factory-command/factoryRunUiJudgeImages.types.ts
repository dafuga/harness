export type JudgeImageProofEntry = {
	path: string;
	sha256: string;
	width: number;
	height: number;
	viewport: string;
	kind: 'full' | 'viewport' | 'reference';
	part: string;
	state: string;
};

export type JudgeImageProof = {
	model: string;
	imageCount: number;
	images: JudgeImageProofEntry[];
	visibleDetails: string[];
	reviewedStates?: string[];
	fallbackReason?: string;
};

export type CollectedJudgeImages = {
	imagePaths: string[];
	images: JudgeImageProofEntry[];
	knownTexts: string[];
	layoutHints: string[];
};
