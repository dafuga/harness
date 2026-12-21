// @harness-uid u_srmhlkz2lx
import type {
	DeclaredFactoryRef,
	FactoryRefFinding,
	PageDesignDeclaration,
	ParsedDesignSpec,
	RepoWiringState
} from '../FactoryReferenceCheckValidator.types';
import { checkComponents } from './compareComponents';
import {
	checkDeclaredInterface,
	checkExistence,
	checkPlatformGroup,
	checkSidePlacement
} from './compareRules';
import { normalizePageKey, normalizePortName } from './parseMarkers';

function pushUnique(seen: Set<string>, out: FactoryRefFinding[], finding: FactoryRefFinding): void {
	const key = [
		finding.code,
		finding.severity,
		finding.factory ?? '',
		finding.page ?? '',
		finding.component ?? '',
		finding.message
	].join('|');
	if (seen.has(key)) return;
	seen.add(key);
	out.push(finding);
}

function checkPageImports(
	designPages: PageDesignDeclaration[],
	repo: RepoWiringState,
	emit: (f: FactoryRefFinding) => void
): void {
	const declaredByPage = new Map<string, Map<string, DeclaredFactoryRef>>();
	for (const page of designPages) {
		const bucket = declaredByPage.get(page.page) ?? new Map<string, DeclaredFactoryRef>();
		for (const ref of page.factories) bucket.set(ref.name, ref);
		declaredByPage.set(page.page, bucket);
	}
	for (const actual of repo.pages) {
		const bucket = declaredByPage.get(actual.page);
		if (!bucket) continue;
		for (const imp of actual.imports) {
			if (bucket.has(imp)) continue;
			emit({
				code: 'page-uses-unlisted-factory',
				severity: 'error',
				factory: imp,
				page: actual.page,
				source: actual.file,
				message: `Page ${actual.file} imports ${imp}, which is not listed in the design for "${actual.page}".`
			});
		}
		checkPageCallSites(actual, repo, emit);
	}
}

function checkPageCallSites(
	actual: RepoWiringState['pages'][number],
	repo: RepoWiringState,
	emit: (f: FactoryRefFinding) => void
): void {
	for (const call of actual.calls) {
		const info = repo.factories.get(call.factory);
		if (!info?.inputs.length) continue;
		const declared = new Set(info.inputs.map(normalizePortName));
		const extra = call.passedKeys.filter((k) => !declared.has(normalizePortName(k)));
		if (!extra.length) continue;
		emit({
			code: 'interface-mismatch',
			severity: 'error',
			factory: call.factory,
			page: actual.page,
			source: call.file,
			message: `Page ${call.file} passes [${extra.join(', ')}] to ${call.factory}, but factory.json declares inputs [${info.inputs.join(', ')}].`
		});
	}
}

function checkDesignUnused(
	designPages: PageDesignDeclaration[],
	repo: RepoWiringState,
	emit: (f: FactoryRefFinding) => void
): void {
	const actualByPage = new Map<string, RepoWiringState['pages']>();
	for (const actual of repo.pages) {
		const list = actualByPage.get(actual.page) ?? [];
		list.push(actual);
		actualByPage.set(actual.page, list);
	}
	for (const page of designPages) {
		const actuals = actualByPage.get(page.page);
		if (!actuals?.length) continue;
		const imported = new Set(actuals.flatMap((a) => a.imports));
		for (const ref of page.factories) {
			if (ref.planned || ref.viaShell) continue;
			emitUnusedIfMissing(ref, { page: page.page, actuals, imported, repo }, emit);
		}
	}
}

function emitUnusedIfMissing(
	ref: DeclaredFactoryRef,
	ctx: {
		page: string;
		actuals: RepoWiringState['pages'];
		imported: Set<string>;
		repo: RepoWiringState;
	},
	emit: (f: FactoryRefFinding) => void
): void {
	if (ref.side === 'server') {
		if (ctx.repo.workerFactories.has(ref.name) || ctx.repo.priorNames.has(ref.name)) return;
		emit({
			code: 'design-lists-unused-factory',
			severity: 'error',
			factory: ref.name,
			page: ctx.page,
			source: ref.source,
			message: `Design lists server factory ${ref.name} for page "${ctx.page}", but it is not wired in Worker dispatch.`
		});
		return;
	}
	if (ctx.imported.has(ref.name)) return;
	emit({
		code: 'design-lists-unused-factory',
		severity: 'error',
		factory: ref.name,
		page: ctx.page,
		source: ref.source,
		message: `Design lists ${ref.name} for page "${ctx.page}", but ${ctx.actuals.map((a) => a.file).join(', ')} does not import it.`
	});
}

function collectPlannedReasons(refs: DeclaredFactoryRef[]): Map<string, string> {
	const reasons = new Map<string, string>();
	for (const ref of refs) {
		if (ref.planned && !reasons.has(ref.name)) {
			reasons.set(ref.name, ref.plannedReason ?? 'planned / not in repo yet');
		}
	}
	return reasons;
}

function withPlannedReason(
	ref: DeclaredFactoryRef,
	plannedReasons: Map<string, string>
): DeclaredFactoryRef {
	const plannedReason = plannedReasons.get(ref.name);
	return plannedReason ? { ...ref, planned: true, plannedReason } : ref;
}

function groupFactoryLevelRefs(
	refs: DeclaredFactoryRef[]
): Map<string, { rep: DeclaredFactoryRef; pages: string[] }> {
	const plannedReasons = collectPlannedReasons(refs);
	const grouped = new Map<string, { rep: DeclaredFactoryRef; pages: string[] }>();
	for (const ref of refs) {
		const normalizedSide = ref.side === 'shared' ? 'client' : ref.side;
		const key = `${ref.name}|${normalizedSide}|${ref.group}|${ref.platform ?? ''}`;
		const normalizedRef = withPlannedReason(ref, plannedReasons);
		const existing = grouped.get(key);
		if (!existing) {
			grouped.set(key, { rep: normalizedRef, pages: ref.page ? [ref.page] : [] });
			continue;
		}
		if (ref.page && !existing.pages.includes(ref.page)) existing.pages.push(ref.page);
	}
	return grouped;
}

function selectPages(spec: ParsedDesignSpec, targetKey: string | undefined) {
	if (!targetKey) return spec.pages;
	const matched = spec.pages.filter((p) => p.page === targetKey);
	if (matched.length) return matched;
	const hasExplicit = spec.sources.some((s) => !s.endsWith('hub-home/hubContracts.json'));
	return hasExplicit ? spec.pages : [];
}

/** @pure Compares parsed design/prototype declarations against repository factories and wiring. */
export function compareFactoryReferences(
	spec: ParsedDesignSpec,
	repo: RepoWiringState,
	target?: string
): { findings: FactoryRefFinding[]; checkedPages: string[]; checkedFactories: string[] } {
	const targetKey = target ? normalizePageKey(target) : undefined;
	const pages = selectPages(spec, targetKey);
	const standalone = targetKey ? [] : spec.standaloneFactories;
	const seen = new Set<string>();
	const findings: FactoryRefFinding[] = [];
	const emit = (f: FactoryRefFinding) => pushUnique(seen, findings, f);
	const checkedFactories = new Set<string>();
	const allRefs = [...pages.flatMap((p) => p.factories), ...standalone];
	for (const { rep, pages: refPages } of groupFactoryLevelRefs(allRefs).values()) {
		checkedFactories.add(rep.name);
		const info = repo.factories.get(rep.name);
		const scoped: DeclaredFactoryRef = {
			...rep,
			...(refPages.length ? { page: refPages.sort().join(', ') } : {})
		};
		checkExistence(scoped, info, emit);
		checkSidePlacement(scoped, info, repo, emit);
		checkPlatformGroup(scoped, repo, emit);
	}
	for (const ref of allRefs) checkDeclaredInterface(ref, repo.factories.get(ref.name), emit);
	checkComponents(pages, repo, targetKey, emit);
	checkPageImports(pages, repo, emit);
	checkDesignUnused(pages, repo, emit);
	return {
		findings,
		checkedPages: [...new Set(pages.map((p) => p.page))].sort(),
		checkedFactories: [...checkedFactories].sort()
	};
}
