import type { BindingLike, ComponentSlot, ComponentSlotMap } from './uiWiringSlotMap.types';

function factoryDetailSlots(): ComponentSlot[] {
	return [
		{ selector: 'main .ex-plain-summary', kind: 'body', label: 'Plain summary (>=16px gap to preview; capitalized "Built"=green)', source: 'part.plainSummary' },
		{ selector: 'main .ex-status-pill, main header .pill', kind: 'badge', label: 'Status capitalized ("Built"=green), shown once', source: 'part.status', formatter: 'capitalize', optional: true },
		{ selector: 'main .ex-factory-preview', kind: 'preview', label: 'Own flow preview only; omit block when null (no No screenshot yet)', source: 'part.preview.thumbUrl', optional: true },
		{ selector: 'section[aria-labelledby="steps-h"] tbody', kind: 'body', label: 'Steps table: no empty cells (missing value shows "Not recorded")', source: 'part.steps', optional: true, emptyText: 'Not recorded' },
		{ selector: 'section[aria-labelledby="run-h"]', kind: 'meta', label: 'Latest run: "Passed" once plus timeLabel', source: 'part.latestRun', optional: true },
		{ selector: 'section[aria-labelledby="steps-h"] p.sub', kind: 'body', label: 'Steps intro (neutral, never task-specific)', source: 'fixed:What runs, in order.' },
		{ selector: 'section[aria-labelledby="mock-h"] p.sub', kind: 'body', label: 'Mock mode intro (neutral, never task-specific)', source: 'fixed:How this factory behaves with sample data.' },
		{ selector: 'section[aria-labelledby="mock-h"] p.body', kind: 'body', label: 'Mock mode body (neutral, never task-specific)', source: 'fixed:In mock mode the same steps run on sample data, so the result can be checked without live data.' }
	];
}

function pageOrComponentDetailSlots(target: string): ComponentSlot[] {
	const slots: ComponentSlot[] = [
		{ selector: 'section[aria-labelledby="screenshots-heading"] > h2#screenshots-heading', kind: 'label', droppedReason: 'ExplorerCaptureGallery owns the Screenshots heading; do not render a second page h2' },
		{ selector: 'section[aria-labelledby="screenshots-heading"] .ex-gallery-grid', kind: 'preview', label: 'part.gallery: object-position:top, 1-line caption, Desktop/Tablet/Phone', source: 'part.gallery[0].url' }
	];
	if (/ProjectComponentDetail/i.test(target)) {
		slots.push(
			{ selector: 'section[aria-labelledby="outputs-heading"] tbody', kind: 'body', label: 'Outputs from part.outputs (missing type/desc = "Not described")', source: 'part.outputs', optional: true, emptyText: 'Not described' },
			{ selector: 'section[aria-labelledby="errors-heading"] .note', kind: 'body', label: 'Declared errors from part.errors only (never hardcoded Card copy)', source: 'part.errors', optional: true, emptyText: 'No declared errors' }
		);
	}
	if (/ProjectPageDetail/i.test(target)) {
		slots.push(
			{ selector: 'section[aria-labelledby="composition-heading"] dd', kind: 'meta', label: 'Composition level: real part.composition.level (NEVER "Planned")', source: 'part.composition.level' },
			{ selector: 'section[aria-labelledby="states-heading"] dd', kind: 'meta', label: 'Label "Declared states" ONCE; render part.states as a list', source: 'part.states[0].title' }
		);
	}
	return slots;
}

function factoriesListSlots(prop: string): ComponentSlot[] {
	return [
		{ selector: 'main section[data-group]', kind: 'label', label: 'Two groups: Hub operations & Build pipeline with count each', source: `${prop}[0].group` },
		{ selector: 'main article.tile h2', kind: 'title', label: 'Square tile title (links to factory detail)', source: `${prop}[0].title` },
		{ selector: 'main article.tile p', kind: 'body', label: 'Plain summary (fallback summary)', source: `${prop}[0].plainSummary` },
		{ selector: 'main article.tile .tile-preview', kind: 'preview', label: 'Optional preview.thumbUrl; if null show stepNames, never No screenshot yet', source: `${prop}[0].preview.thumbUrl`, optional: true }
	];
}

function explorerProjectNameSource(hasOverview: boolean, hasPart: boolean, listField: string | undefined): string {
	if (hasOverview) return 'overview.projectName';
	if (hasPart) return 'part.projectName';
	return listField ? `${listField}[0].projectName` : 'rows[0].projectName';
}

function detailCrumbSlots(target: string): ComponentSlot[] {
	const isFactory = /ProjectFactoryDetail/i.test(target);
	const partLabelField = isFactory ? 'part.name' : 'part.title';
	return [
		{ selector: 'nav.ex-crumb span[aria-current="page"]', kind: 'meta', label: `Current part (span aria-current="page" with ${partLabelField}, no <a>)`, source: partLabelField, emptyText: 'Part' },
		...(isFactory ? factoryDetailSlots() : pageOrComponentDetailSlots(target))
	];
}

function isCrumbNth(b: BindingLike, nth: number): boolean {
	return b.selector.includes('nav.ex-crumb') && b.selector.includes(`a:nth-of-type(${nth})`);
}

export function deriveExplorerBreadcrumbSlotMap(target: string, bindings: readonly BindingLike[]): ComponentSlotMap | null {
	const projectCrumb = bindings.find((b) => isCrumbNth(b, 2));
	if (!projectCrumb) return null;
	const comp = projectCrumb.component;
	const pageFields = bindings.filter((b) => b.component === comp && b.kind === 'field');
	const hasOverview = pageFields.some((b) => b.prop === 'overview');
	const hasPart = pageFields.some((b) => b.prop === 'part');
	const listField = pageFields.find((b) => b.prop !== 'projectId' && b.prop !== 'title')?.prop;
	const slots: ComponentSlot[] = [
		{ selector: 'nav.ex-crumb a:nth-of-type(2)', kind: 'meta', label: 'Project crumb: projectName, fallback "Project", never projectId', source: explorerProjectNameSource(hasOverview, hasPart, listField), emptyText: 'Project' }
	];
	if (hasPart || bindings.some((b) => b.component === comp && isCrumbNth(b, 5))) slots.push(...detailCrumbSlots(target));
	if (hasOverview) {
		slots.push({ selector: 'main article.tile .tile-preview, main .tile-preview', kind: 'preview', label: 'Tile preview thumbUrl (sample-page/card/factory; null = No screenshot yet)', source: 'overview.changedParts[0].preview.thumbUrl' });
	}
	if (/^ProjectFactories$/i.test(target)) slots.push(...factoriesListSlots(listField ?? 'factories'));
	return { component: comp, containerSelector: 'nav.ex-crumb', slots };
}
