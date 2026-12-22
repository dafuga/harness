import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, posix, relative, resolve } from 'node:path';
import { checkGit } from '../checkGit';
import { dependencies, graph, vitestJobs } from '../checkUnitGraph';
import { unitJobs as importedJobs } from '../checkUnitJobs';
import type { UnitJob } from '../checkUnitProtocol.types';
import { isLight, safetySet } from './checkUnitLight';

export { dependencies, graph };

/** What one test file read the last time it passed. */
export interface ReadRecord {
	testFile: string;
	/** The test's own code and everything it imports, as they were then. */
	closure: string;
	unknown: boolean;
	files: string[];
	dirs: string[];
}

/** Reads are recorded and used for the light gate's tests only. */
function gated(root: string) {
	let safety: string[] = [];
	try {
		safety = safetySet(root);
	} catch {
		// A tree without the list, such as an older commit, has no safety tests.
	}
	const listed = new Set(safety);
	return (job: UnitJob) => !!job.testFile && isLight(job, listed);
}

/** Kept beside the scores, so it travels wherever they are cached. */
const folder = (root: string) =>
	resolve(
		root,
		checkGit(root, ['rev-parse', '--git-common-dir']),
		'harness-unit-results/tree-scores/reads'
	);
const recordName = (testFile: string) =>
	createHash('sha256').update(testFile).digest('hex') + '.json';

function readRecord(out: string, testFile: string): ReadRecord | undefined {
	try {
		return JSON.parse(readFileSync(join(out, recordName(testFile)), 'utf8'));
	} catch {
		return undefined;
	}
}

function trackedBlobs(root: string) {
	const blobs = new Map<string, string>();
	for (const record of checkGit(root, ['ls-files', '--stage', '-z']).split('\0')) {
		const [metadata, path] = record.split('\t');
		if (path && metadata) blobs.set(path, metadata);
	}
	return blobs;
}

/** Hashes a test's import closure; reading every source once serves all tests of a commit. */
const sources = new Map<string, (job: UnitJob) => string>();
function closureOf(root: string, head: string) {
	const key = root + head;
	let known = sources.get(key);
	if (!known) {
		const blobs = trackedBlobs(root);
		const imports = graph(root, [...blobs.keys()]);
		known = (job) => {
			const hash = createHash('sha256');
			for (const file of dependencies(imports, [job.testFile!]))
				hash.update(file + '\0' + (blobs.get(file) ?? 'absent') + '\0');
			return hash.digest('hex');
		};
		sources.set(key, known);
	}
	return known;
}

/** The record of a test, unless it cannot say what the test reads now. */
function records(root: string) {
	const out = folder(root);
	const head = checkGit(root, ['rev-parse', 'HEAD']);
	return (job: UnitJob): ReadRecord | undefined => {
		const record = readRecord(out, job.testFile!);
		if (record && !record.unknown && record.closure === closureOf(root, head)(job)) return record;
	};
}

/** @pure Whether a changed path is one the test read, or lies in a folder it listed. */
export function touches(record: Pick<ReadRecord, 'files' | 'dirs'>, changed: string[]) {
	const files = new Set(record.files);
	const dirs = new Set(record.dirs);
	return changed.some((path) => {
		if (files.has(path)) return true;
		for (let at = posix.dirname(path); ; at = posix.dirname(at)) {
			if (dirs.has(at)) return true;
			if (at === '.') return false;
		}
	});
}

/** Every test that read a changed file, and every test whose reads are not known. */
export function recordedReaders(root: string, changed: string[]): UnitJob[] {
	const paths = checkGit(root, ['ls-files', '-z']).split('\0').filter(Boolean);
	const current = records(root);
	return vitestJobs(paths)
		.filter(gated(root))
		.filter((job) => {
			const record = current(job);
			return !record || touches(record, changed);
		});
}

/** The units a change selects: those its imports reach, then the tests its reads reach. */
export function unitJobs(root: string, changed?: string[], includeTests = false): UnitJob[] {
	const jobs = importedJobs(root, changed, includeTests);
	if (!changed) return jobs;
	const chosen = new Set(jobs.map((job) => job.id));
	return [...jobs, ...recordedReaders(root, changed).filter((job) => !chosen.has(job.id))];
}

/** Jobs with what they read added to their files, so a cached pass ends when that changes. */
export function withReads(root: string, jobs: UnitJob[], blobs: Map<string, string>): UnitJob[] {
	const head = checkGit(root, ['rev-parse', 'HEAD']);
	const current = records(root);
	const light = gated(root);
	return jobs.map((job) => {
		if (!light(job)) return job;
		const record = current(job);
		if (!record) return { ...job, files: [...job.files, 'unknown-reads@' + head] };
		const listed = new Set(record.dirs);
		const inside = [...blobs.keys()].filter((path) => listed.has(posix.dirname(path)));
		return { ...job, files: [...job.files, ...record.files, ...inside] };
	});
}

/** The environment that makes a Vitest run note its reads in `log`. */
export function readsEnvironment(root: string, log: string): Record<string, string> {
	const hook = join(import.meta.dirname, 'checkUnitReadsHook.cjs');
	const options = [process.env.NODE_OPTIONS, `--require="${hook}"`].filter(Boolean).join(' ');
	return { NODE_OPTIONS: options, HARNESS_READS_DIR: log, HARNESS_READS_ROOT: root };
}

function noted(log: string) {
	const tests = new Map<string, [string, string][]>();
	for (const file of readdirSync(log))
		for (const line of readFileSync(join(log, file), 'utf8').split('\n').slice(0, -1)) {
			const [testFile, kind, name] = JSON.parse(line) as [string, string, string];
			tests.set(testFile, [...(tests.get(testFile) ?? []), [kind, name]]);
		}
	return tests;
}

/** Saves what the passed files read. A file the hook never saw gets no record and stays unknown. */
export function recordReads(root: string, log: string, passed: UnitJob[]) {
	if (!passed.length) return;
	try {
		const tests = noted(log);
		const out = folder(root);
		const closure = closureOf(root, checkGit(root, ['rev-parse', 'HEAD']));
		mkdirSync(out, { recursive: true });
		for (const job of passed.filter(gated(root))) {
			const events = tests.get(job.testFile!);
			if (!events) continue;
			const of = (wanted: string) =>
				[...new Set(events.filter(([kind]) => kind === wanted).map(([, name]) => name))].sort();
			const record: ReadRecord = {
				testFile: relative(root, join(root, job.testFile!)),
				closure: closure(job),
				unknown: of('unknown').length > 0,
				files: of('file'),
				dirs: of('dir')
			};
			writeFileSync(join(out, recordName(record.testFile)), JSON.stringify(record));
		}
	} catch (error) {
		console.error('Test reads not recorded: ' + (error as Error).message);
	}
}
