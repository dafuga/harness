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
