export function routeTarget(route: { path: string; query: string[] }, rest: URLSearchParams) {
	const valid = (s: string) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.:-]{0,255}$/.test(s);
	const path = [];
	for (const part of route.path.split('/')) {
		if (!part.startsWith(':')) {
			path.push(part);
			continue;
		}
		const name = 'arg.' + part.slice(1),
			value = rest.get(name);
		if (!value || !valid(value)) return null;
		path.push(encodeURIComponent(value));
		rest.delete(name);
	}
	const query = new URLSearchParams();
	for (const name of route.query) {
		const value = rest.get('q.' + name);
		if (value === null) continue;
		if (value.length > 2048) return null;
		query.set(name, value);
		rest.delete('q.' + name);
	}
	if (rest.size) return null;
	const target = path.join('/');
	return { target, query };
}
export function requestEncoder(
	routes: Record<string, { path: string; method: string }>,
	decode: (params: URLSearchParams, method: string) => unknown
) {
	return function encode(page: string, method: string, address: string) {
		if (!address.startsWith('/api/') || address.includes('#')) throw Error('Invalid page request');
		const url = new URL(address, 'https://local.invalid');
		const path = url.pathname.split('/');
		for (const [operation, route] of Object.entries(routes)) {
			if (route.method !== method) continue;
			const template = route.path.split('/');
			const params = new URLSearchParams({ page, operation });
			if (
				template.length !== path.length ||
				!template.every((part, index) => {
					if (!part.startsWith(':')) return part === path[index];
					params.set('arg.' + part.slice(1), decodeURIComponent(path[index]!));
					return true;
				})
			)
				continue;
			for (const [k, v] of url.searchParams) params.append('q.' + k, v);
			if (decode(params, method)) return params;
		}
		throw Error('Unregistered page request');
	};
}

// The host supplies the same route table used by its server. Match the path
// before the method so a wrong verb never falls through to a generic gateway.
export function factoryRoute(
	bindings: readonly { factory: string; routes: readonly string[]; methods: readonly string[] }[],
	{ path, method }: { path: string; method: string }
) {
	const parts = path.split('/');
	const matches = bindings.flatMap(({ factory, routes, methods }) =>
		routes.flatMap((route) => {
			const pattern = route.split('/');
			const rest = /^\[\.\.\.\w+\]$/.test(pattern.at(-1)!);
			if (rest ? parts.length < pattern.length - 1 : parts.length !== pattern.length) return [];
			let rank = '';
			for (const [i, part] of pattern.entries()) {
				if (rest && i === pattern.length - 1) rank += '0';
				else if (/^\[\w+\]$/.test(part) && parts[i]) rank += '1';
				else if (part === parts[i]) rank += '2';
				else return [];
			}
			return [{ factory, route, methods, rank: rank + '3' }];
		})
	);
	const best = matches
		.map(({ rank }) => rank)
		.sort()
		.at(-1);
	const selected = matches.filter(({ rank, methods }) => rank === best && methods.includes(method));
	if (selected.length !== 1) throw Error('Expected one factory binding for ' + method + ' ' + path);
	const { factory, route } = selected[0]!;
	return { factory, route };
}
