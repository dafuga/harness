// @harness-uid u_kw7hf3onif
// Explorer detail capture-gallery composition contract. Every explorer detail
// target (ProjectPageDetail, ProjectComponentDetail, HubProjectPageDetailPage)
// must compose ExplorerCaptureGallery and bind real TestFactory captures
// (never synthetic or placeholder images) across states and viewports.
import type {
	CompositionBindingRow,
	CompositionRequirement,
	CompositionSpec
} from './uiWiringComposition.types';

const galleryComponent =
	'packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';

const galleryRequirement: CompositionRequirement = {
	name: 'ExplorerCaptureGallery',
	component: galleryComponent,
	role: 'the TestFactory capture gallery across states and viewports'
};

const specs: CompositionSpec[] = [
	{ page: 'ProjectPageDetail', required: [galleryRequirement] },
	{ page: 'ProjectComponentDetail', required: [galleryRequirement] }
];

function targetKey(target: string): string {
	return target.trim().replace(/^Hub/, '').replace(/Page$/, '').toLowerCase();
}

function suffix(path: string): string {
	return path.split('/').slice(-2).join('/');
}

function present(paths: readonly string[], requirement: CompositionRequirement): boolean {
	const wanted = suffix(requirement.component);
	return paths.some((p) => p === requirement.component || suffix(p) === wanted);
}

function missing(spec: CompositionSpec, paths: readonly string[]): CompositionRequirement[] {
	return spec.required.filter((r) => !present(paths, r));
}

export function gallerySpecFor(target: string): CompositionSpec | undefined {
	const key = targetKey(target);
	return specs.find((s) => targetKey(s.page) === key);
}

export function isGalleryTarget(target: string): boolean {
	return gallerySpecFor(target) !== undefined;
}

/** Fail-closed gallery composition check for planned bindings (empty = composed). */
export function galleryIssues(
	target: string,
	rows: readonly CompositionBindingRow[]
): string[] {
	const spec = gallerySpecFor(target);
	if (!spec || !rows.length) return [];
	return missing(
		spec,
		rows.map((r) => r.component)
	).map(
		(r) =>
			`Explorer detail ${target} must compose catalog component ${r.name} (${r.component}); monolith page bindings are rejected`
	);
}

/** Bundle check for emitted files: a detail page without ExplorerCaptureGallery is a monolith. */
export function gallerySourceIssues(target: string, paths: readonly string[]): string[] {
	const spec = gallerySpecFor(target);
	if (!spec) return [];
	return missing(spec, paths).map(
		(r) =>
			`Explorer detail ${target} bundle is a monolith: missing catalog component file ${r.name} (${r.component})`
	);
}

/** Build prompt hook: compose ExplorerCaptureGallery with real TestFactory captures only. */
export function galleryPromptText(target: string): string {
	const spec = gallerySpecFor(target);
	if (!spec) return '';
	return [
		'Explorer detail capture gallery (reuse-first; never a monolith or synthetic captures):',
		...spec.required.map(
			(r) =>
				`- Compose ${r.name} (${r.component}) for ${r.role}; bind its planned props to ${r.name} and emit it as its own file in the bundle.`
		),
		'- Render only real TestFactory captures from the build with "Captured from build" captions; prohibit synthetic, placeholder, or invented captures.',
		'- Preserve the approved design tokens, layout, and keyboard lightbox navigation (Escape, ArrowLeft, ArrowRight) from ExplorerCaptureGallery.'
	].join('\n');
}
