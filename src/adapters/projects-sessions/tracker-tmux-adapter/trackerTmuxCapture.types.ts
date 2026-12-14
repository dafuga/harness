// @harness-uid u_fyf7e7kyi5
export type PaneCommand = (
	args: string[]
) => Promise<{ code: number; stdout: string; stderr: string }>;
