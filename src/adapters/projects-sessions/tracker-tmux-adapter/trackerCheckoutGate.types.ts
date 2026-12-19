// @harness-uid u_uaeavhckin
export interface GateState {
	active: boolean;
	queue: Array<{ grant: () => void }>;
}
