// @harness-uid u_mrxopsqh35
import type { PieceKind } from '../../templates/scaffoldTypes';

export type FrameworkId = 'sveltekit';

export interface FrameworkScaffold {
	projectKind: 'app';
	projectTemplateCommand: string;
	projectTemplateModule: string;
	appOnlyKinds: readonly PieceKind[];
	supportedKinds: readonly PieceKind[];
}

export interface FrameworkProfile {
	id: string;
	name: string;
	detectionSummary: string;
	detect: (root: string) => Promise<boolean>;
	scaffold: FrameworkScaffold;
	instructionsFile: string;
	instructions: string;
	instructionRules: readonly string[];
}

export interface FrameworkDetectionMatch {
	ok: true;
	profile: FrameworkProfile;
}

export interface FrameworkDetectionRefusal {
	ok: false;
	detectedStack?: string;
	trackedIssueUrl?: string;
	message: string;
}

export type FrameworkDetectionResult = FrameworkDetectionMatch | FrameworkDetectionRefusal;
