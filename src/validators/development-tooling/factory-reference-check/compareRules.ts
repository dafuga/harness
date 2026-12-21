// @harness-uid u_srmhlkz2lx
import type {
	DeclaredFactoryRef,
	FactoryRefFinding,
	RepoFactoryInfo,
	RepoWiringState
} from '../FactoryReferenceCheckValidator.types';
import { normalizePortName } from './parseMarkers';

const IDENTIFIER_PORT_RE = /^[A-Za-z_][A-Za-z0-9._/-]*$/;

function whereLabel(ref: DeclaredFactoryRef): string {
	return ref.page ? `page "${ref.page}" (${ref.source})` : ref.source;
}

function emitMissingDesign(
	ref: DeclaredFactoryRef,
	info: RepoFactoryInfo | undefined,
	emit: (f: FactoryRefFinding) => void
): void {
	if (ref.planned || info?.planned) {
		const reason = ref.plannedReason ?? info?.plannedReason ?? 'planned / not in repo yet';
		emit({
			code: 'planned-factory',
			severity: 'warning',
			factory: ref.name,
			page: ref.page,
			source: ref.source,
			message: `${ref.name} is marked ${reason} (referenced on ${whereLabel(ref)}; designs/factories/${ref.name}/factory.json not in repo yet).`
		});
		return;
	}
	emit({
		code: 'missing-factory',
		severity: 'error',
		factory: ref.name,
		page: ref.page,
		source: ref.source,
		message: `${ref.name} is referenced on ${whereLabel(ref)} but designs/factories/${ref.name}/factory.json does not exist.`
	});
}

/** @pure Checks factory existence in designs/factories and output/built-factories. */
export function checkExistence(
	ref: DeclaredFactoryRef,
	info: RepoFactoryInfo | undefined,
	emit: (f: FactoryRefFinding) => void
): void {
	if (!info?.hasDesignJson) {
		emitMissingDesign(ref, info, emit);
		return;
	}
	if (info.built) return;
	if (ref.planned || info.planned) {
		emit({
			code: 'planned-factory',
			severity: 'warning',
			factory: ref.name,
			page: ref.page,
			source: ref.source,
			message: `${ref.name} is marked planned and has no built output in output/built-factories/${ref.name} yet.`
		});
		return;
	}
	emit({
		code: 'missing-built-factory',
		severity: 'error',
		factory: ref.name,
		page: ref.page,
		source: ref.source,
		message: `${ref.name} has designs/factories/${ref.name}/factory.json but is not built in output/built-factories/${ref.name}.`
	});
}

function serverReasonText(info: RepoFactoryInfo, repo: RepoWiringState, name: string): string {
	const serverAlias = repo.priorNames.get(name);
	if (info.relaysApiRoute) return `relays ${info.relaysApiRoute}`;
	if (serverAlias) return `dispatches to ${serverAlias} in Worker`;
	if (repo.workerFactories.has(name)) return 'registered in Worker dispatch';
	return `has placement "${info.placements.join(', ')}" in factory.json`;
}

function isServerSideFactory(info: RepoFactoryInfo, repo: RepoWiringState, name: string): boolean {
	return info.side === 'server' || repo.workerFactories.has(name) || repo.priorNames.has(name);
}

/** @pure Checks client vs server placement against factory.json and Worker dispatch. */
export function checkSidePlacement(
	ref: DeclaredFactoryRef,
	info: RepoFactoryInfo | undefined,
	repo: RepoWiringState,
	emit: (f: FactoryRefFinding) => void
): void {
	if (!info) return;
	const serverSide = isServerSideFactory(info, repo, ref.name);
	const isClient = ref.side === 'client' || ref.side === 'shared';
	const suffix = ref.page ? ` on page "${ref.page}"` : '';
	if (isClient && serverSide) {
		emit({
			code: 'wrong-side-placement',
			severity: 'error',
			factory: ref.name,
			page: ref.page,
			source: ref.source,
			message: `${ref.name} is placed on the client side${suffix}, but it is a server factory (${serverReasonText(info, repo, ref.name)}).`
		});
		return;
	}
	if (ref.side === 'server' && info.side === 'client' && !serverSide && !info.relaysApiRoute) {
		emit({
			code: 'wrong-side-placement',
			severity: 'error',
			factory: ref.name,
			page: ref.page,
			source: ref.source,
			message: `${ref.name} is placed on the server side${suffix}, but its factory.json declares client-only placement.`
		});
	}
}

/** @pure Checks platform-only factory groups against harness.platforms.json and adapters. */
export function checkPlatformGroup(
	ref: DeclaredFactoryRef,
	repo: RepoWiringState,
	emit: (f: FactoryRefFinding) => void
): void {
	if (ref.group !== 'platform' || !ref.platform || !repo.platformIds.size) return;
	const { platform } = ref;
	const suffix = ref.page ? ` on page "${ref.page}"` : '';
	if (!repo.platformIds.has(platform)) {
		emit({
			code: 'platform-mismatch',
			severity: 'error',
			factory: ref.name,
			page: ref.page,
			source: ref.source,
			message: `${ref.name} is grouped under platform "${platform}"${suffix}, which is not listed in harness.platforms.json.`
		});
		return;
	}
	const status = repo.platformStatuses.get(platform);
	const adapters = repo.platformAdapters.get(platform) ?? [];
	if (status === 'not-configured' || !adapters.length) {
		const why =
			status === 'not-configured'
				? `marked "${status}" in harness.platforms.json`
				: 'has no matching platform adapter';
		emit({
			code: 'platform-mismatch',
			severity: 'error',
			factory: ref.name,
			page: ref.page,
			source: ref.source,
			message: `${ref.name} is grouped under platform "${platform}"${suffix}, but platform "${platform}" ${why}.`
		});
	}
}

function comparePortList(
	kind: 'modules' | 'inputs' | 'outputs',
	expected: string[],
	actual: string[],
	ctx: { ref: DeclaredFactoryRef; emit: (f: FactoryRefFinding) => void }
): void {
	const structured = expected.filter((item) => IDENTIFIER_PORT_RE.test(item));
	if (!structured.length || !actual.length) return;
	const declared = new Set(actual.map(normalizePortName));
	const missing = structured.filter((item) => !declared.has(normalizePortName(item)));
	if (!missing.length) return;
	const { ref, emit } = ctx;
	emit({
		code: 'interface-mismatch',
		severity: 'error',
		factory: ref.name,
		page: ref.page,
		source: ref.source,
		message: `${ref.name} declares ${kind} [${actual.join(', ')}], which do not match design ${kind} [${missing.join(', ')}]${ref.page ? ` on page "${ref.page}"` : ''}.`
	});
}

/** @pure Checks declared modules, inputs, and outputs against factory.json. */
export function checkDeclaredInterface(
	ref: DeclaredFactoryRef,
	info: RepoFactoryInfo | undefined,
	emit: (f: FactoryRefFinding) => void
): void {
	if (!info?.hasDesignJson) return;
	if (ref.modules?.length) comparePortList('modules', ref.modules, info.modules, { ref, emit });
	if (ref.inputs?.length) comparePortList('inputs', ref.inputs, info.inputs, { ref, emit });
	if (ref.outputs?.length) comparePortList('outputs', ref.outputs, info.outputs, { ref, emit });
}
