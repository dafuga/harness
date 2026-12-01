import type { BrowserRowSpec } from './browserRowTypes';
import type { LockedRow } from './shadowTypes';

function videoEvidenceRefItem() {
	return {
		id: 'v1',
		kind: 'video',
		file: 'v.mp4',
		video: {
			unit: 'u.demo',
			clipId: 'c1',
			frameCount: 10,
			fps: 2,
			poster: { url: '' },
			reference: { viewport: 'desktop', hash: 'h1' }
		}
	};
}

export function adaptVideoEvidenceBrowserRow(row: LockedRow): BrowserRowSpec | null {
	const componentFile =
		'packages/reports/src/components/verification-evidence/VideoEvidence.svelte';
	if (row.caseId === 'loading-flags') {
		return {
			pkgDir: 'packages/reports',
			componentFile,
			props: { item: videoEvidenceRefItem(), assetBase: '/assets/' },
			routes: [
				{ urlPattern: '**/assets/v.mp4', neverResolve: true },
				{ urlPattern: '**/api/video-flags*', neverResolve: true }
			],
			renderOnly: true,
			checks: [
				{
					kind: 'text',
					target: { selector: 'p[role="status"]' },
					contains: 'Loading frame feedback…'
				}
			]
		};
	}
	if (row.caseId === 'load-error') {
		return {
			pkgDir: 'packages/reports',
			componentFile,
			props: { item: videoEvidenceRefItem(), assetBase: '/assets/' },
			routes: [
				{ urlPattern: '**/assets/v.mp4', neverResolve: true },
				{ urlPattern: '**/api/video-flags*', status: 500, body: {} }
			],
			renderOnly: true,
			checks: [
				{ kind: 'text', target: { role: 'alert' }, contains: 'Frame feedback failed (500).' }
			]
		};
	}
	if (row.caseId === 'playback-error') {
		return {
			pkgDir: 'packages/reports',
			componentFile,
			props: { item: { id: 'v2', kind: 'video', file: 'v.mp4' }, assetBase: '/assets/' },
			renderOnly: true,
			actions: [{ kind: 'dispatchEvent', target: { selector: 'video' }, event: 'error' }],
			checks: [
				{
					kind: 'text',
					target: { role: 'alert' },
					contains: 'The recorded video could not be played. Download the original to inspect it.'
				}
			]
		};
	}
	if (row.caseId === 'flag-saved') {
		return {
			pkgDir: 'packages/reports',
			componentFile,
			props: { item: videoEvidenceRefItem(), assetBase: '/assets/' },
			routes: [
				{ urlPattern: '**/assets/v.mp4', neverResolve: true },
				{ method: 'GET', urlPattern: '**/api/video-flags*', status: 200, body: { flags: [] } },
				{
					method: 'POST',
					urlPattern: '**/api/video-flags*',
					status: 200,
					body: {
						flag: {
							id: 'f1',
							status: 'open',
							frameNumber: 0,
							atSeconds: 0.5,
							note: 'x',
							clip: { unit: 'u.demo', clipId: 'c1', viewport: 'desktop' }
						}
					}
				}
			],
			actions: [
				{ kind: 'setDomProp', target: { selector: 'video' }, name: 'readyState', value: 2 },
				{ kind: 'dispatchEvent', target: { selector: 'video' }, event: 'loadeddata' },
				{ kind: 'click', target: { role: 'button', name: 'Flag current frame' } }
			],
			checks: [
				{
					kind: 'text',
					target: {
						role: 'button',
						within: { role: 'list', name: 'Frame feedback' },
						nth: 0
					},
					contains: 'Open · 0.50s'
				}
			]
		};
	}
	return null;
}

function navbarBaseProps(category = 'overview') {
	const mainCommit = {
		commit: 'aaa1111',
		short: 'aaa1111',
		branches: ['main'],
		at: '2026-12-01T00:00:00Z',
		summary: 'init'
	};
	const devCommit = {
		commit: 'bbb2222',
		short: 'bbb2222',
		branches: ['dev'],
		at: '2026-12-01T00:00:00Z',
		summary: 'dev'
	};
	return {
		base: '/explorer',
		repository: 'harness',
		scope: {
			location: { branch: 'main', category },
			branch: 'main',
			tip: 'aaa1111',
			commit: 'aaa1111',
			atTip: true,
			mode: 'current'
		},
		index: {
			defaultBranch: 'main',
			branches: [
				{ name: 'main', head: 'aaa1111' },
				{ name: 'dev', head: 'bbb2222' }
			],
			revisions: [mainCommit, devCommit]
		},
		commits: [mainCommit]
	};
}

export function adaptNavbarBrowserRow(row: LockedRow): BrowserRowSpec | null {
	const componentFile =
		'packages/reports/src/components/explorer-ui/harness-navbar/HarnessNavbar.svelte';
	const common = {
		pkgDir: 'packages/reports',
		componentFile,
		callbacks: ['onroute'],
		returns: { href: '/explorer/target' }
	};
	if (row.caseId === 'navbar-home-plain-click') {
		return {
			...common,
			props: navbarBaseProps('overview'),
			actions: [{ kind: 'click', target: { role: 'link', name: 'Harness' } }],
			checks: [{ kind: 'callCount', name: 'onroute', equals: 1 }]
		};
	}
	if (row.caseId === 'navbar-modified-click') {
		return {
			...common,
			props: navbarBaseProps('overview'),
			actions: [
				{ kind: 'click', target: { role: 'link', name: 'Harness' }, modifiers: ['Control'] }
			],
			checks: [{ kind: 'callCount', name: 'onroute', equals: 0 }]
		};
	}
	if (row.caseId === 'navbar-category-linked') {
		return {
			...common,
			props: navbarBaseProps('overview'),
			actions: [{ kind: 'click', target: { role: 'link', name: 'Code' } }],
			checks: [{ kind: 'callCount', name: 'onroute', equals: 1 }]
		};
	}
	if (row.caseId === 'navbar-module-tabs') {
		return {
			...common,
			props: navbarBaseProps('components'),
			actions: [
				{
					kind: 'click',
					target: {
						role: 'tab',
						name: 'Helpers',
						within: { role: 'tablist', name: 'Code categories' }
					}
				}
			],
			checks: [{ kind: 'callCount', name: 'onroute', equals: 1 }]
		};
	}
	if (row.caseId === 'navbar-selectors-branch') {
		return {
			...common,
			props: navbarBaseProps('overview'),
			actions: [
				{ kind: 'selectOption', target: { role: 'combobox', name: 'Branch' }, value: 'dev' }
			],
			checks: [{ kind: 'callCount', name: 'onroute', equals: 1 }]
		};
	}
	return null;
}
