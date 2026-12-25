import type { DesignMatchPartReport, DesignMatchRoundRecord } from './factoryRunUiDesignDiff.types';
import type { TargetWithCrops } from './factoryRunUiDesignMatchConfig';
import type { PartLoopEnv } from './factoryRunUiDesignMatchLoop.types';

export interface PartTrack {
	target: TargetWithCrops;
	rounds: DesignMatchRoundRecord[];
	started: number;
	notes: number;
	status: DesignMatchPartReport['status'];
	bestMatch: number;
}

export interface PhaseBatchHooks {
	evaluate: (
		env: PartLoopEnv,
		target: TargetWithCrops,
		roundNum: number
	) => Promise<{ roundRecord: DesignMatchRoundRecord; uiPartCode: string }>;
	noteTracker: (env: PartLoopEnv, text: string) => number;
	finalize: (
		env: PartLoopEnv,
		target: TargetWithCrops,
		meta: { status: DesignMatchPartReport['status']; started: number; notes: number },
		rounds: DesignMatchRoundRecord[]
	) => DesignMatchPartReport;
}
