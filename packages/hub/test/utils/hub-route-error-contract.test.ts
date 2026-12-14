import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	CONTRACT_ERROR_MAP,
	hubRouteError
} from '../../src/utils/networking-security/hub-route-shell/hubRouteResponse';

test('every error code declared by server-placed Hub factories is mapped in CONTRACT_ERROR_MAP', async () => {
	const factoriesDir = join(process.cwd(), '../../designs/factories');
	const checked: string[] = [];
	for (const entry of readdirSync(factoriesDir, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const defPath = join(factoriesDir, entry.name, 'factory.json');
		let parsed: {
			context?: { app?: string };
			steps?: Array<{ placement?: string }>;
			data?: Array<{ owner?: string }>;
			interface?: { errors?: Array<{ code?: string }> };
		};
		try {
			parsed = JSON.parse(readFileSync(defPath, 'utf8'));
		} catch {
			continue;
		}
		if (!/hub/i.test(parsed.context?.app ?? '')) continue;
		const isServer = (parsed.steps ?? []).some((step) => step.placement === 'server');
		const usesHubDataModule = (parsed.data ?? []).some((d) =>
			(d.owner ?? '').startsWith('packages/hub/src/lib/')
		);
		if (!isServer || !usesHubDataModule) continue;
		for (const err of parsed.interface?.errors ?? []) {
			if (!err.code) continue;
			checked.push(`${entry.name}:${err.code}`);
			expect(
				Object.hasOwn(CONTRACT_ERROR_MAP, err.code),
				`Missing CONTRACT_ERROR_MAP entry for ${entry.name} error ${err.code}`
			).toBe(true);
			const res = hubRouteError(Object.assign(new Error('x'), { code: err.code }));
			expect(res.status).toBe(CONTRACT_ERROR_MAP[err.code].status);
			expect(await res.json()).toEqual({ error: CONTRACT_ERROR_MAP[err.code].code });
		}
	}
	expect(checked.length).toBeGreaterThan(0);
	expect(checked).toContain('ListProjects:COLLABORATION_DISABLED');
});
