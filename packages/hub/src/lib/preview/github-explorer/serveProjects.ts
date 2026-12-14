import { executeListProjects } from '../../../../../../output/built-factories/ListProjects/steps/list-projects/list-projects';
import { executeReadProject } from '../../../../../../output/built-factories/ReadProject/steps/read-project/read-project';
import { executeReadPartsOverview } from '../../../../../../output/built-factories/ReadPartsOverview/steps/read-parts-overview/read-parts-overview';
import { executeReadPartsList } from '../../../../../../output/built-factories/ReadPartsList/steps/read-parts-list/read-parts-list';
import { executeReadPartDetail } from '../../../../../../output/built-factories/ReadPartDetail/steps/read-part-detail/read-part-detail';

// UUIDv5 for https://github.com/dafuga/harness. The public URL stays /projects/harness.
const projectId = '41239a78-ed16-59a7-b244-f0fb94d1114c';
const headers = {
	'Cache-Control': 'private, no-store',
	'X-Content-Type-Options': 'nosniff',
	'Cross-Origin-Resource-Policy': 'same-origin'
};
const refuse = (status: number) => new Response(null, { status, headers });
interface Catalog {
	commit: string;
	project: { id: string; sourceRepository: string; collaborationCommit: string };
	overview: unknown;
	lists: Record<string, unknown[]>;
	details: Record<string, unknown>;
}
interface Snapshot {
	commit: string;
	packed: string;
	images: Record<string, string>;
}
interface Access {
	environment?: string;
	linked: (actor: string) => Promise<boolean>;
	resolve: (request: Request) => Promise<{ actor: { id: string } } | null>;
	snapshot: () => Snapshot;
}

let cached: { commit: string; data: Catalog } | undefined;
async function unpack(source: Snapshot) {
	if (cached?.commit === source.commit) return cached.data;
	const input = Uint8Array.from(atob(source.packed), (char) => char.charCodeAt(0));
	const stream = new Response(input).body!.pipeThrough(new DecompressionStream('gzip'));
	const data: Catalog = await new Response(stream).json();
	if (
		!/^[a-f0-9]{40}$/.test(source.commit) ||
		data.commit !== source.commit ||
		data.project.collaborationCommit !== source.commit ||
		data.project.id !== 'harness' ||
		data.project.sourceRepository !== 'dafuga/harness'
	)
		throw Error('Invalid snapshot');
	cached = { commit: source.commit, data };
	return data;
}

function adapter(c: Catalog) {
	return {
		projects: async (
			action: string,
			r: Record<string, unknown>
		): Promise<Record<string, unknown>> => {
			if (action !== 'read') throw Error();
			if (r.operation === 'list') return { projects: [c.project] };
			if (r.projectId !== projectId) throw Error();
			if (r.operation === 'read') return { project: c.project };
			const commit = c.commit;
			if (r.commit !== commit) throw Error();
			if (r.operation === 'readPartsOverview') return { commit, overview: c.overview };
			const kind = String(r.kind);
			if (!Object.hasOwn(c.lists, kind)) throw Error();
			if (r.operation === 'readPartsList') return { commit, items: c.lists[kind] };
			const key = kind + '/' + r.partId;
			if (r.operation === 'readPartDetail' && Object.hasOwn(c.details, key))
				return { commit, kind, detail: c.details[key] };
			throw Error();
		}
	};
}

async function props(path: string, c: Catalog) {
	const deps = adapter(c);
	if (path === 'projects') return executeListProjects({}, deps);
	if (path === 'harness') return executeReadProject({ projectId }, deps);
	const input = { projectId, commit: c.commit };
	if (path === 'harness/parts') return executeReadPartsOverview(input, deps);
	const [, , kind, partId] = path.split('/');
	if (!partId) {
		const { items } = await executeReadPartsList({ ...input, kind }, deps);
		return kind === 'factories' ? { factories: items } : { parts2: items };
	}
	if (!Object.hasOwn(c.details, kind + '/' + partId)) return null;
	const { detail } = await executeReadPartDetail({ ...input, kind, partId }, deps);
	return { part: detail };
}

export async function serveProjects(request: Request, access: Access) {
	const url = new URL(request.url);
	const path = url.pathname.slice('/api/preview-explorer/'.length);
	if (
		!['local', 'staging'].includes(access.environment ?? '') ||
		!url.pathname.startsWith('/api/preview-explorer/') ||
		url.search ||
		!/^(projects|harness(\/images\/[A-Za-z0-9_-]+|\/parts(\/(pages|components|factories)(\/[a-zA-Z0-9_.-]+)?)?)?)$/.test(
			path
		)
	)
		return refuse(404);
	if (request.method !== 'GET') return refuse(405);
	try {
		const session = await access.resolve(request);
		if (!session) return refuse(401);
		if (!session.actor.id || !(await access.linked(session.actor.id))) return refuse(403);
		const source = access.snapshot();
		if (path.startsWith('harness/images/')) {
			const name = path.split('/')[2];
			if (!Object.hasOwn(source.images, name)) return refuse(404);
			return new Response(
				Uint8Array.from(atob(source.images[name]), (s) => s.charCodeAt(0)),
				{ headers: { ...headers, 'Content-Type': 'image/png' } }
			);
		}
		const value = await props(path, await unpack(source));
		return value ? Response.json(value, { headers }) : refuse(404);
	} catch {
		return refuse(503);
	}
}
