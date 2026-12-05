// @harness-uid u_gs5pnxnxt4
/** The model:effort for each fixed task type, as model-status.md states them. */
export interface TrackerTaskTable {
	defaultGemini?: 'neon';
	coordinator?: string;
	design?: string;
	deployBuildflexity?: string;
	/** Deploys of every other project. */
	deploy?: string;
	/** Model:effort for automated PR / code checks. */
	checker?: string;
}
