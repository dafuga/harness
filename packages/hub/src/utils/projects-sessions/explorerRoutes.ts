import type {
	ExplorerMatch,
	ExplorerMountResult,
	ExplorerPageId,
	ExplorerPartsSource,
	ExplorerRoute,
	ExplorerSection
} from './explorerRoutes.types';

/**
 * The seven project-parts routes under every project. List pages sit on the
 * section segment; detail pages take one secure part id. Projects stays the
 * active shell destination on all of them.
 */
export const explorerRoutes: readonly ExplorerRoute[] = [
	{
		page: 'projectParts',
		pattern: '/projects/:id/parts',
		nav: 'projects',
		section: null,
		detail: false
	},
	{
		page: 'projectPages',
		pattern: '/projects/:id/parts/pages',
		nav: 'projects',
		section: 'pages',
		detail: false
	},
	{
		page: 'projectPageDetail',
		pattern: '/projects/:id/parts/pages/:partId',
		nav: 'projects',
		section: 'pages',
		detail: true
	},
	{
		page: 'projectComponents',
		pattern: '/projects/:id/parts/components',
		nav: 'projects',
		section: 'components',
		detail: false
	},
	{
		page: 'projectComponentDetail',
		pattern: '/projects/:id/parts/components/:partId',
		nav: 'projects',
		section: 'components',
		detail: true
	},
	{
		page: 'projectFactories',
		pattern: '/projects/:id/parts/factories',
		nav: 'projects',
		section: 'factories',
		detail: false
	},
	{
		page: 'projectFactoryDetail',
		pattern: '/projects/:id/parts/factories/:partId',
		nav: 'projects',
		section: 'factories',
		detail: true
	}
];

const sections: readonly ExplorerSection[] = ['pages', 'components', 'factories'];

/** @pure Whether a value is one secure path segment: no separators, traversal, query or control characters. */
export function isSecureIdSegment(id: string): boolean {
	if (id === '' || id !== id.trim() || id === '.' || id === '..') return false;
	if (id.length > 256) return false;
	for (const char of id) {
		const code = char.codePointAt(0) ?? 0;
		if (code < 0x20 || code === 0x7f) return false;
		if (char === '/' || char === '\\' || char === '?' || char === '#') return false;
	}
	return true;
}

/** @pure Decode one path segment once; null when malformed or unsafe after decoding. */
function secureSegment(segment: string): string | null {
	let decoded: string;
	try {
		decoded = decodeURIComponent(segment);
	} catch {
		return null;
	}
	return isSecureIdSegment(decoded) ? decoded : null;
}

/** @pure The plain href for one secure id, or null when the id is unsafe. */
function hrefFor(parts: readonly string[]): string | null {
	if (!parts.every(isSecureIdSegment)) return null;
	return '/' + parts.map(encodeURIComponent).join('/');
}

/** @pure Plain link to one project's parts overview, or null on an unsafe project id. */
export function projectPartsHref(projectId: string): string | null {
	return hrefFor(['projects', projectId, 'parts']);
}

/** @pure Plain link to one project's pages list, or null on an unsafe project id. */
export function projectPagesHref(projectId: string): string | null {
	return hrefFor(['projects', projectId, 'parts', 'pages']);
}

/** @pure Plain link to one page detail, or null on an unsafe project or part id. */
export function projectPageHref(projectId: string, partId: string): string | null {
	return hrefFor(['projects', projectId, 'parts', 'pages', partId]);
}

/** @pure Plain link to one project's components catalog, or null on an unsafe project id. */
export function projectComponentsHref(projectId: string): string | null {
	return hrefFor(['projects', projectId, 'parts', 'components']);
}

/** @pure Plain link to one component detail, or null on an unsafe project or part id. */
export function projectComponentHref(projectId: string, partId: string): string | null {
	return hrefFor(['projects', projectId, 'parts', 'components', partId]);
}

/** @pure Plain link to one project's factories list, or null on an unsafe project id. */
export function projectFactoriesHref(projectId: string): string | null {
	return hrefFor(['projects', projectId, 'parts', 'factories']);
}

/** @pure Plain link to one factory detail, or null on an unsafe project or part id. */
export function projectFactoryHref(projectId: string, partId: string): string | null {
	return hrefFor(['projects', projectId, 'parts', 'factories', partId]);
}

function pageFor(section: ExplorerSection, detail: boolean): ExplorerPageId {
	if (section === 'pages') return detail ? 'projectPageDetail' : 'projectPages';
	if (section === 'components') return detail ? 'projectComponentDetail' : 'projectComponents';
	return detail ? 'projectFactoryDetail' : 'projectFactories';
}

/**
 * @pure The explorer page for a pathname, with decoded secure ids, or null
 * when no pattern matches. Query, hash and trailing slashes are ignored,
 * mirroring hubPageForRoute; unsafe or missing ids never match a detail.
 */
export function explorerPageForPath(pathname: string): ExplorerMatch | null {
	const path = (pathname.split(/[?#]/)[0] ?? '').replace(/\/+$/, '') || '/';
	const raw = path.split('/').filter(Boolean);
	if (raw[0] !== 'projects' || raw[2] !== 'parts' || raw.length < 3 || raw.length > 5) return null;
	const projectId = secureSegment(raw[1] ?? '');
	if (!projectId) return null;
	if (raw.length === 3) return { page: 'projectParts', projectId, partId: null, section: null };
	const section = raw[3] ?? '';
	if (!sections.includes(section as ExplorerSection)) return null;
	const typed = section as ExplorerSection;
	if (raw.length === 4)
		return { page: pageFor(typed, false), projectId, partId: null, section: typed };
	const partId = secureSegment(raw[4] ?? '');
	if (!partId) return null;
	return { page: pageFor(typed, true), projectId, partId, section: typed };
}

/**
 * Resolve one explorer mount through the genuine API-backed source. Fails
 * closed: no matching route, no source, a source failure or an empty bag all
 * leave the page unmounted with nothing invented. Only a non-empty bag the
 * source returned mounts, forwarded verbatim like HubPages.
 */
export async function resolveExplorerMount(input: {
	pathname: string;
	source?: ExplorerPartsSource | null;
}): Promise<ExplorerMountResult> {
	const match = explorerPageForPath(input.pathname);
	if (!match) return { match: null, mount: false, bag: null, failure: 'no-route' };
	if (!input.source) return { match, mount: false, bag: null, failure: 'no-source' };
	let bag: Awaited<ReturnType<ExplorerPartsSource['load']>>;
	try {
		bag = await input.source.load({
			page: match.page,
			projectId: match.projectId,
			partId: match.partId
		});
	} catch {
		return { match, mount: false, bag: null, failure: 'source-error' };
	}
	if (!bag || Object.keys(bag).length === 0) {
		return { match, mount: false, bag: null, failure: 'empty-bag' };
	}
	return { match, mount: true, bag, failure: null };
}

/**
 * @pure Whether a resolved mount may render: the server must have named a
 * signed-in account, mirroring the session gate on every signed-in route.
 */
export function explorerMountAllowed(signedIn: boolean, result: ExplorerMountResult): boolean {
	return signedIn && result.mount;
}
