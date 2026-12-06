import type { vaultAddLoginRunData } from './build-plan-vault-dialogs-data';

export type VaultRunSpec = typeof vaultAddLoginRunData;

export interface PlanOutput {
	name: string;
	main: { name: string }[];
	shared: {
		name: string;
		description: string;
		usedBy: string[];
		decision: string;
		designMatch: string | null;
		plannedBy?: string;
	}[];
	data: {
		name: string;
		description: string;
		usedBy: string[];
		repoPath?: string;
		status: string;
		plannedBy?: string;
	}[];
}
