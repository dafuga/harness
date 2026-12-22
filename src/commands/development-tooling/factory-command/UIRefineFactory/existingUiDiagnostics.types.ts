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
