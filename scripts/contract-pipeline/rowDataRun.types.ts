// @harness-uid u_h2cj5iwl23
import type { RowDataOptions, RowDataStage, UnitRowData } from './rowData.types';
import type { RowDataFormats } from './rowDataFormats';

export interface RowDataRunOptions extends Omit<RowDataOptions, 'formats'> {
	/** The tasks directory to read. It is never written to. */
	tasks: string;
	/** The units to work on; all of the directory's when empty. */
	units: string[];
	formats: RowDataFormats;
	/** Units in flight at once. */
	parallel?: number;
	onUnit?: (report: UnitRowData) => void;
}

export interface RowDataReport {
	stage: RowDataStage;
	model: string;
	effort: 'low' | 'medium';
	rounds: number;
	formats: Pick<RowDataFormats, 'path' | 'documented' | 'undocumented'>;
	units: UnitRowData[];
	totals: {
		units: number;
		rows: number;
		hadData: number;
		written: number;
		proven: number;
		unproven: number;
		errors: number;
		calls: number;
		costUsd: number;
		seconds: number;
	};
}
