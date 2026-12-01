// SSR worker side of the stand-ins: builds props from real exports, then places the functions.
import type { ViteDevServer } from 'vite';
import { placeAt, placeStandIns, StandInPathError } from './standInRuntime';
import { StandInGap } from './standInSchema';
import type { BuiltProp, Placed, SsrStandIns } from './standIns.types';

const DEFECT = 'contract-defect';

function messageOf(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/** Loads every build module through the row's Vite server, so it shares the component's Svelte. */
export async function loadBuilders(server: ViteDevServer, builds: BuiltProp[]): Promise<Placed[]> {
	const loaded: Placed[] = [];
	for (const [i, build] of builds.entries()) {
		try {
			loaded.push(await server.ssrLoadModule(build.file));
		} catch (err) {
			const detail = `could not be loaded: ${messageOf(err)}`;
			throw new StandInGap(`ssr.builds[${i}].file`, detail, DEFECT);
		}
	}
	return loaded;
}

function callBuilder(build: BuiltProp, module: Placed, at: string): unknown {
	const make = module[build.export];
	if (typeof make !== 'function') {
		const found = build.export in module ? 'is not a function' : 'is not exported by the file';
		throw new StandInGap(`${at}.export`, `${build.export} ${found}.`, DEFECT);
	}
	let made: unknown;
	try {
		made = (make as (...args: unknown[]) => unknown)(...structuredClone(build.args));
	} catch (err) {
		throw new StandInGap(at, `${build.export} threw: ${messageOf(err)}`, DEFECT);
	}
	const assigned = Object.keys(build.assign).length > 0;
	if (assigned && (typeof made !== 'object' || made === null)) {
		throw new StandInGap(
			`${at}.assign`,
			`${build.export} returned no object to assign to.`,
			DEFECT
		);
	}
	try {
		if (assigned) Object.assign(made as Placed, structuredClone(build.assign));
	} catch (err) {
		throw new StandInGap(`${at}.assign`, `cannot be assigned: ${messageOf(err)}`, DEFECT);
	}
	return made;
}

/** The props of one render: a copy of the row's JSON, then `builds`, then `functions`. */
export function standInProps(given: Placed, standIns: SsrStandIns, builders: Placed[]): Placed {
	const props = structuredClone(given);
	const built = standIns.builds.map((build, i) =>
		callBuilder(build, builders[i], `ssr.builds[${i}]`)
	);
	try {
		standIns.builds.forEach((build, i) => placeAt(props, build.path, built[i]));
		placeStandIns(
			props,
			standIns.functions,
			standIns.builds.map((build) => build.path)
		);
	} catch (err) {
		if (err instanceof StandInPathError) throw new StandInGap('ssr.functions', err.message);
		throw err;
	}
	return props;
}
