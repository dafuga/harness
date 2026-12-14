export interface SensitiveRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface CapturedViewport {
	dataUrl: string;
	width: number;
	height: number;
	redactedCount: number;
}
