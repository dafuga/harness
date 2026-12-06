import type { TrackerModelRung } from './parseTrackerModelSpec.types';

export type TrackerTaskDifficulty = 'easy' | 'hard';

export interface TrackerAbArmConfig {
	arm: string;
	model: string;
}

export interface TrackerAbRoutingConfig {
	enabled?: boolean;
	easyArm?: TrackerAbArmConfig;
	hardArms?: readonly TrackerAbArmConfig[];
}

export interface TrackerAbPick {
	rung: TrackerModelRung;
	arm: string;
	difficulty: TrackerTaskDifficulty;
	reason: string;
}
