// @harness-uid u_bl6xl2h4a3
export type ManualLiveness =
	| { state: 'none' }
	| { state: 'live'; signalAt: number }
	| { state: 'unknown'; signalAt: number }
	| { state: 'stopped'; stoppedAt: number };
