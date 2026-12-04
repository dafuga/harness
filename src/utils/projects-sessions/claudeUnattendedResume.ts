// @harness-uid u_hzwgxuz3y2
/**
 * Claude Code asks whether to resume an old, large conversation from a summary. Nobody is there
 * to answer an automatic restart, so these settings put both thresholds out of reach.
 */
export function claudeUnattendedResume() {
	return {
		CLAUDE_CODE_RESUME_TOKEN_THRESHOLD: '1000000000',
		CLAUDE_CODE_RESUME_THRESHOLD_MINUTES: '1000000000'
	};
}
