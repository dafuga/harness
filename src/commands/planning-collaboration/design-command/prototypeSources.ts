import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';

const folders = [
	'packages/hub/src/built/components',
	'packages/hub/src/built/pages',
	'src/components'
];

function directory(root: string, dir: string) {
	const path = resolve(root, dir);
	try {
		if (realpathSync(path) !== path) return [];
		return readdirSync(path, { recursive: true, encoding: 'utf8' }).sort();
	} catch {
		return [];
	}
}

// Keep examples, script bodies and arbitrary literal values out of model context.
export function componentFacts(source: string) {
	const body = source.replace(/<script\b[^>]*\bmodule\b[^>]*>[\s\S]*?<\/script>/gi, '');
	const props = body.match(/let\s*\{[^{}]*\}\s*:\s*\{([^{}]+)\}\s*=\s*\$props\(/)?.[1] ?? '';
	const fields = Array.from(
		props.matchAll(/(?:^|[;\n])\s*(\w+)\??:\s*([^;\n]+)/g),
		(m) =>
			m[1] +
			': ' +
			m[2]
				.replace(/(['"]).*?\1/g, 'literal')
				.replace(/[^\w <>:?,()[\]|=]/g, '')
				.slice(0, 85)
	);
	const choices = Array.from(
		body.matchAll(/\[\s*'([a-z-]{1,20})',\s*'([A-Za-z ]{1,30})'\s*\]/g),
		(m) => m[1] + '=' + m[2]
	);
	const markup = body.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
	const labels = Array.from(
		markup.matchAll(/(?:aria-label="|>)([A-Za-z][A-Za-z ]{1,32})(?:"|<)/g),
		(m) => m[1].trim()
	);
	const children = Array.from(markup.matchAll(/<([A-Z]\w+)\b/g), (m) => m[1]);
	return {
		props: fields.slice(0, 20),
		choices: choices.slice(0, 12),
		labels: [...new Set(labels)].slice(0, 12),
		children: [...new Set(children)].slice(0, 12)
	};
}

function inspect(root: string, file: string) {
	const path = join(root, file);
	if (realpathSync(path) !== path || statSync(path).size > 150000) return [];
	const facts = componentFacts(readFileSync(path, 'utf8'));
	if (!Object.values(facts).some((values) => values.length)) return [];
	return [{ name: basename(path, '.svelte'), file: relative(root, path), ...facts }];
}

export function prototypeInventory(root: string) {
	const base = realpathSync(root);
	const components = folders.flatMap((dir) =>
		directory(base, dir)
			.filter((file) => /^[\w/-]+\.svelte$/.test(file))
			.slice(0, 100)
			.flatMap((file) => inspect(base, join(dir, file)))
	);
	const factories = directory(base, 'designs/factories')
		.filter((file) => /^\w+Factory\/factory\.json$/.test(file))
		.map((file) => file.split('/')[0]);
	return { components, factories };
}
