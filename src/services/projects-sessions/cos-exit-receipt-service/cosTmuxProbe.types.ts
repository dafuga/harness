// @harness-uid u_dlqac77gb2
export interface CosTmuxProbeOptions {
	tmux: string;
	socket?: string;
	sessionName?: string;
	processNames?: readonly string[];
	psExecutable?: string;
}
