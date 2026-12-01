// @harness-uid u_h2cj5iwl23
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { expectedModel } from './liveAdapters';
import { rowDataUnit } from './rowData';
import type { RowDataOptions, RowDataStage, UnitRowData } from './rowData.types';
import type { RowDataFormats } from './rowDataFormats';
import { loadTaskDocs, writeDoc, type LoadedDoc } from './rowDataTasks';
import { runLimited } from './stepLimit';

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

/** The names HARNESS_ROW_DATA_STAGE takes: the contract author's model (default) or the build model. */
const stages: Record<string, RowDataStage> = {
	contract: 'build-sonnet',
	write: 'build-sonnet',
	'build-sonnet': 'build-sonnet',
	build: 'build'
};

/** The run's switches, read from the environment in one place. */
export function rowDataSettings(env: Record<string, string | undefined> = process.env) {
	const named = env.HARNESS_ROW_DATA_STAGE ?? 'contract';
	const stage = stages[named];
	if (!stage)
		throw new Error(
			`HARNESS_ROW_DATA_STAGE is "${named}"; it takes ${Object.keys(stages).join(', ')}.`
		);
	const count = (name: string, fallback: number, least: number) => {
		const value = Number(env[name] ?? fallback);
		if (!Number.isFinite(value) || value < least)
			throw new Error(name + ' is not a usable number.');
		return value;
	};
	return {
		stage,
		effort: env.HARNESS_ROW_DATA_EFFORT === 'medium' ? ('medium' as const) : ('low' as const),
		rounds: Math.floor(count('HARNESS_ROW_DATA_ROUNDS', 2, 0)),
		parallel: Math.floor(count('HARNESS_ROW_DATA_PARALLEL', 3, 1)),
		unitSeconds: count('HARNESS_ROW_DATA_UNIT_SECONDS', 180, 1),
		callBudget: count('HARNESS_ROW_DATA_CALL_BUDGET', 0.3, 0.01)
	};
}

/**
 * The row data stage over a tasks directory: every chosen task document is copied to the output
 * directory with proven data on its rows, and row-data.json says what happened to each unit.
 */
export async function runRowData(run: RowDataRunOptions): Promise<RowDataReport> {
	const started = Date.now();
	const tasks = resolve(run.tasks);
	const out = resolve(run.out);
	if (out === tasks || out.startsWith(tasks + sep))
		throw new Error(
			'The output directory must be outside the tasks directory, which is read only.'
		);
	mkdirSync(out, { recursive: true, mode: 0o700 });
	const docs = loadTaskDocs(tasks);
	const units = run.units.length ? run.units : [...docs.keys()];
	const options: RowDataOptions = { ...run, out, formats: run.formats.text };
	const reports = await runLimited(units, run.parallel ?? 3, async (unit) => {
		const report = await oneUnit(options, docs.get(unit), unit);
		run.onUnit?.(report);
		return report;
	});
	const { path, documented, undocumented } = run.formats;
	const stage = run.stage ?? 'build-sonnet';
	const report: RowDataReport = {
		stage,
		model: expectedModel(stage),
		effort: run.effort ?? 'low',
		rounds: run.rounds ?? 2,
		formats: { path, documented, undocumented },
		units: reports,
		totals: totals(reports, Date.now() - started)
	};
	writeFileSync(join(out, 'row-data.json'), JSON.stringify(report, null, 1) + '\n');
	return report;
}

/** A unit that cannot be worked on goes out as it came in, is reported, and the set goes on. */
async function oneUnit(
	options: RowDataOptions,
	loaded: LoadedDoc | undefined,
	unit: string
): Promise<UnitRowData> {
	if (!loaded) return notWorked(unit, 'No task document for ' + unit + '.');
	try {
		const { doc, report } = await rowDataUnit(options, loaded);
		writeDoc(options.out, loaded.name, doc);
		return report;
	} catch (error) {
		options.signal.throwIfAborted();
		writeDoc(options.out, loaded.name, loaded.doc);
		const why = error instanceof Error ? error.message : 'unknown failure';
		return { ...notWorked(unit, why), file: loaded.name };
	}
}

function notWorked(unit: string, error: string): UnitRowData {
	return {
		unit,
		rows: 0,
		hadData: 0,
		written: 0,
		proven: 0,
		unproven: [],
		dropped: [],
		ignored: [],
		calls: 0,
		costUsd: 0,
		seconds: 0,
		error
	};
}

function totals(reports: UnitRowData[], elapsedMs: number): RowDataReport['totals'] {
	const sum = (read: (report: UnitRowData) => number) =>
		reports.reduce((total, report) => total + read(report), 0);
	return {
		units: reports.length,
		rows: sum((report) => report.rows),
		hadData: sum((report) => report.hadData),
		written: sum((report) => report.written),
		proven: sum((report) => report.proven),
		unproven: sum((report) => report.unproven.length),
		errors: sum((report) => (report.error ? 1 : 0)),
		calls: sum((report) => report.calls),
		costUsd: Number(sum((report) => report.costUsd).toFixed(4)),
		seconds: Math.round(elapsedMs / 100) / 10
	};
}
