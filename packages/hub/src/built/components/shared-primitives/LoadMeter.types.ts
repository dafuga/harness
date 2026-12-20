export type LoadMetricKey = 'cpu' | 'memory' | 'disk';

export type LoadMeterTone = 'normal' | 'warning' | 'unavailable';

export interface LoadMeterProps {
	cpu?: number | null;
	memory?: number | null;
	disk?: number | null;
	offline?: boolean;
	warningThreshold?: number;
	label?: string;
}

export interface LoadMeterRow {
	key: LoadMetricKey;
	label: string;
	value: number | null;
	displayValue: string;
	widthPct: number;
	tone: LoadMeterTone;
}
