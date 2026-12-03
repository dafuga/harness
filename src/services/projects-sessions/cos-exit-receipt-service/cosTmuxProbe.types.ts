export interface CosTmuxProbeOptions {
	tmux: string;
	socket?: string;
	sessionName?: string;
	processNames?: readonly string[];
	psExecutable?: string;
}
