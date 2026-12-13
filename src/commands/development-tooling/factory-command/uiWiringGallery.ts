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
export function galleryIssues(target: string, rows: readonly CompositionBindingRow[]): string[] {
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

/** Shared by plan inference and both UI build modes. Never infer a native platform from width. */
export function navigationEvidencePrompt(target: string): string {
	const key = targetKey(target);
	if (key === 'pagesshell')
		return [
			'Keep one persistent SvelteKit layout. Use plain internal anchors at the planned mount.',
			'No page picker, forced reload, external target, location assignment or redirect.',
			'The phone More button opens the same destinations as the sidebar.',
			'Set display:flex; align-items:center; gap:11px on each sidebar anchor.',
			'Use one 18px icon set with stroke-width:1.75 and a complete symmetric Settings gear.',
			'Center the stacked phone icons horizontally over their labels.'
		].join(' ');
	if (
		![
			'projects',
			'projectdetail',
			'projectparts',
			'projectpages',
			'projectcomponents',
			'projectfactories',
			'projectpagedetail',
			'projectcomponentdetail',
			'projectfactorydetail'
		].includes(key)
	)
		return '';
	const rules = [
		'Use responsive square tiles. Bind real totals and working internal routes by project and part id.',
		'Show only TestFactory build captures from the Explorer factory for the exact project, part, state and viewport.',
		'Plan loading, captured, missing and failed states. Show “No screenshot yet” on absent or failed media, never a broken image or a mock.',
		'Page and component tiles show the capture and title. Factory tiles show name and one short description.',
		'Page copy is strictly for end users: never leak internal instructions, data-source names (ReadRegistry, ReadPartDetail, ReadPartsList, ReadPartsOverview, TestFactory, HubPagesShell) or brief wording (page-shaped, screenshot wells).',
		'Use user-facing headings (Parts, Pages, Components, Factories), never internal module names. Never draw the Harness logo inside framed page content; HubPagesShell owns it.',
		'Share one consistent breadcrumb and Pages/Components/Factories tab bar style. Keep tile titles unbroken (no break-all), prevent capture preview clipping at all viewports, keep local filters ui-local (never bound to a detail item route), and display only fields returned by the operation.'
	];
	if (key === 'projectdetail')
		rules.push(
			'Apps lists the project’s actual platforms. For Harness use Web desktop, Mac window and iPhone.',
			'Each tile needs its own platform Home capture from the current build, name, one-line status and a working Open route.',
			'Never substitute a browser viewport capture for native evidence. Keep the app route usable without media.'
		);
	return rules.join(' ');
}
