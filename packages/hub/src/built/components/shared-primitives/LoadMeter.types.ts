export type LoadMetricKey = 'cpu' | 'memory' | 'disk';

export type LoadMeterTone = 'normal' | 'warning' | 'unavailable';

export interface LoadMeterProps {
	cpu?: number | null;
	memory?: number | null;
	disk?: number | null;
	offline?: boolean;
	loading?: boolean;
	warningThreshold?: number;
	label?: string;
	cpuDetail?: string;
	memoryDetail?: string;
	diskDetail?: string;
}

export interface LoadMeterRow {
	key: LoadMetricKey;
	label: string;
	value: number | null;
	displayValue: string;
	detail: string;
	widthPct: number;
	tone: LoadMeterTone;
}
