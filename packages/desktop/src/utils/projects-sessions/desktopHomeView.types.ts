// @harness-uid u_xxjw7sfoen
/** How far the read of this computer's Home has come, and which app shows it. */
export interface DesktopHomeReading {
	settled: boolean;
	now: number;
	surface?: 'mac' | 'phone';
}
