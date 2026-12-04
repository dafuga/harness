// @harness-uid u_q6uhwdh7r6
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import type { ShadowVerdict } from './shadowTypes';
import type { ComponentFault, OwnedSourcesLookup } from './browserRowLane.types';
export type { OwnedSourcesLookup } from './browserRowLane.types';

/** Absolute source files a unit owns per specification/units/<id>.json, or undefined if unknown. */
export function loadOwnedSources(repoRoot: string, unitId: string): string[] | undefined {
	const unitPath = join(repoRoot, 'specification/units', `${unitId}.json`);
	if (!existsSync(unitPath)) return undefined;
	const unit = JSON.parse(readFileSync(unitPath, 'utf8')) as { owns?: { source?: unknown } };
	const files = Array.isArray(unit.owns?.source) ? (unit.owns.source as unknown[]) : [];
	return files.filter((f): f is string => typeof f === 'string').map((f) => resolve(repoRoot, f));
}

function inside(root: string, path: string): boolean {
	return path.startsWith(root + sep);
}

/**
 * A row may only mount a file its unit owns, from a package directory inside the repository.
 * A row naming another unit's file is a contract defect; an owned file that is missing is refused.
 */
export function checkComponentFile(
	repoRoot: string,
	unitId: string,
	spec: { pkgDir: string; componentFile: string },
	owned: string[] | undefined
): { component: string } | ComponentFault {
	const component = resolve(repoRoot, spec.componentFile);
	const pkg = resolve(repoRoot, spec.pkgDir);
	if (!inside(repoRoot, component) || !inside(repoRoot, pkg) || !existsSync(pkg)) {
		return {
			verdict: 'contract-defect',
			reason: `Row paths leave the repository or name a missing package: ${spec.pkgDir}, ${spec.componentFile}.`
		};
	}
	if (!owned) {
		return {
			verdict: 'contract-defect',
			reason: `Unit ${unitId} has no unit spec, so ownership of ${spec.componentFile} cannot be confirmed.`
		};
	}
	if (!owned.includes(component)) {
		return {
			verdict: 'contract-defect',
			reason: `${spec.componentFile} is not a source file owned by unit ${unitId}.`
		};
	}
	if (!existsSync(component)) {
		return { verdict: 'refused', reason: `Missing file: ${spec.componentFile}` };
	}
	return { component };
}
