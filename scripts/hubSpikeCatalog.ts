// @harness-uid u_pfnbgtfiaw
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import contracts from '../packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';
export const hash = (input: string | Buffer) => createHash('sha256').update(input).digest('hex');
const adapters: Record<string, string[]> = {
	agents: ['AgentCard'],
	computers: ['LoadMeter'],
	settings: ['ListRow'],
	home: ['NumberTile', 'ListRow', 'TaskCard'],
	tasks: ['TaskCard'],
	reminders: ['ListRow'],
	projects: ['ListRow', 'PartCard'],
	platforms: ['ListRow', 'PlatformCard'],
	prototype: ['NumberTile', 'ListRow'],
	app: ['ListRow'],
	vault: ['ListRow'],
	signin: ['SignInPage']
};
export const names = Object.keys(adapters).map(
	(k) => contracts.pages[k as keyof typeof contracts.pages].name
);
export function lookup(name: string) {
	const [id, contract] =
		Object.entries(contracts.pages).find(
			([key, p]) => adapters[key] && p.name.toLowerCase() === name.toLowerCase()
		) ?? [];
	if (!id || !contract) throw Error('Unknown Hub migration page. Choose ' + names.join(', '));
	const base =
		'output/build-plans/prototypes/' +
		(['home', 'settings'].includes(id) ? 'harness-hub-final/home-settings' : 'harness-hub');
	const crops = JSON.parse(readFileSync(base + '/reference-crops.json', 'utf8')).crops;
	const references = ['desktop', 'phone'].map((viewport) => {
		const crop = Object.values(
			crops as Record<
				string,
				{
					viewport: string;
					page: string;
					kind: string;
					state: string;
					file: string;
					sha256: string;
				}
			>
		).find(
			(c) => c.page === id && c.kind === 'page' && c.state === 'default' && c.viewport === viewport
		);
		if (!crop || !/^reference-crops\/page-[A-Za-z]+-default-(desktop|phone)\.png$/.test(crop.file))
			throw Error('Missing page reference ' + id);
		const file = base + '/' + crop.file;
		if (hash(readFileSync(resolve(file))) !== crop.sha256) throw Error('Changed reference ' + file);
		return { file, sha256: crop.sha256 };
	});
	return {
		id,
		name: contract.name,
		layout: ['signin', 'prototype', 'app'].includes(id) ? 'Standalone' : contract.layout,
		components: adapters[id],
		references,
		client: contract.own.a,
		server: contract.own.s
	};
}
