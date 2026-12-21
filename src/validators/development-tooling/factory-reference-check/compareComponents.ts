// @harness-uid u_srmhlkz2lx
import type {
	FactoryRefFinding,
	PageDesignDeclaration,
	RepoWiringState
} from '../FactoryReferenceCheckValidator.types';

/** @pure Flags components that reference or directly import factories instead of taking props only. */
export function checkComponents(
	pages: PageDesignDeclaration[],
	repo: RepoWiringState,
	targetKey: string | undefined,
	emit: (f: FactoryRefFinding) => void
): void {
	for (const page of pages) {
		for (const comp of page.components) {
			for (const factoryName of comp.factoryRefs) {
				emit({
					code: 'component-references-factory',
					severity: 'error',
					component: comp.name,
					factory: factoryName,
					page: page.page,
					source: page.source,
					message: `Component "${comp.name}" references ${factoryName} in ${page.source}; components must take props only.`
				});
			}
		}
	}
	if (targetKey) return;
	for (const comp of repo.componentImports) {
		for (const factoryName of comp.factories) {
			emit({
				code: 'component-references-factory',
				severity: 'error',
				component: comp.component,
				factory: factoryName,
				source: comp.file,
				message: `Component ${comp.file} imports ${factoryName} directly; components must take props only.`
			});
		}
	}
}
