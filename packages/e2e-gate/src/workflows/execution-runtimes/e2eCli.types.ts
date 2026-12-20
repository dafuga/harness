import type {
	E2eBudgetMode,
	E2eProfileName,
	E2eTargetName
} from '../../validators/verification-evidence/E2eConfig.types';
import type { NetworkGateStats } from '../../services/networking-security/networkProfiles.types';

export interface GateCliArgs {
	port: number;
	controlPort: number;
	profile: E2eProfileName;
	seed: number;
	stateFile?: string;
	allowedOriginsRaw?: string;
	faultUpstream?: string;
	faultTarget?: E2eTargetName;
	faultPort: number;
	faultLog?: string;
}

export interface BudgetCliArgs {
	budgetFile: string;
	perfDirs: string[];
	artifactsDir: string;
	mode: E2eBudgetMode;
	propose: boolean;
	markdown: boolean;
}

export interface EntrypointSummary {
	suite: string;
	profile: E2eProfileName;
	seed: number;
	target: E2eTargetName;
	runtimeUsed: 'container';
	imageDigest: string | null;
	gitSha: string | null;
	exitCode: number;
	budgetOk: boolean | null;
	durationMs: number;
	startedAt: string;
	finishedAt: string;
	gateStats: NetworkGateStats;
}
