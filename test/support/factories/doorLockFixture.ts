import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FactorySpec } from '../../../packages/factory-runtime/src';

export const DOOR_LOCK_FIXTURE_PATH = join(
	process.cwd(),
	'test/support/factories/door-lock.factory.json'
);

export function loadDoorLockFixture(): FactorySpec {
	return JSON.parse(readFileSync(DOOR_LOCK_FIXTURE_PATH, 'utf8')) as FactorySpec;
}
