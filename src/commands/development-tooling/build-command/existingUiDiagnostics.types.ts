export interface MeasuredBox {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface MeasuredBoxDelta {
	label: string;
	expected: MeasuredBox;
	actual: MeasuredBox;
	dx: number;
	dy: number;
	dw: number;
	dh: number;
}

export interface RefineMeasurementInput {
	part: string;
	state: string;
	viewport: 'phone' | 'desktop';
	match: number;
	expected: number[];
	actual: number[];
	diffImage?: string;
	referenceImage?: string;
	actualImage?: string;
	boxDeltas?: MeasuredBoxDelta[];
}

export interface WorstCropDiagnostic {
	cropId: string;
	part: string;
	state: string;
	viewport: 'phone' | 'desktop';
	match: number;
	diffSummary: string;
	regions: string[];
	boxDeltas: MeasuredBoxDelta[];
	attachedImages: string[];
}

export interface RefineDiagnosticsResult {
	worstCrops: WorstCropDiagnostic[];
	images: string[];
}
