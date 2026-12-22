import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { checkApproval } from '../src/workflows/factory-line/modules/checkApproval';

const named = 'a'.repeat(40);
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const record = { commit: named, path: 'plan.json', sha256: sha('approved') };

function repo(
	over: { record?: object | string | null; head?: string; disk?: string; at?: string | null } = {}
) {
	const { head = 'approved', disk = 'approved', at = 'approved' } = over;
	const blobs: Record<string, string | undefined> = {
		'HEAD:./approved.json':
			over.record === null
				? undefined
				: typeof over.record === 'string'
					? over.record
					: JSON.stringify({ ...record, ...over.record }),
		'HEAD:./plan.json': head,
		[`${named}:./plan.json`]: at ?? undefined
	};
	return {
		git: (args: string[]) => {
			if (args[2] === '-e') {
				if (at === null) throw new Error('unknown commit');
				return Buffer.from('');
			}
			const blob = blobs[args.at(-1)!];
			if (blob === undefined) throw new Error('missing');
			return Buffer.from(blob);
		},
		readFile: () => (disk === '' ? undefined : Buffer.from(disk))
	};
}
const check = (over?: Parameters<typeof repo>[0]) =>
	checkApproval(repo(over), { path: 'plan.json', approvalPath: 'approved.json' });
const changed = { approved: false, reason: 'changed' };
const missing = { approved: false, reason: 'missing' };

describe('check-approval', () => {
	it('approves the same path and hash, even when Git no longer has the named commit', () => {
		expect(check()).toEqual({ approved: true, record });
		expect(check({ at: null })).toEqual({ approved: true, record });
	});
	it('refuses a file changed on disk only, at HEAD only, or both', () => {
		expect(check({ disk: 'edited' })).toMatchObject(changed);
		expect(check({ head: 'edited' })).toMatchObject(changed);
		expect(check({ head: 'edited', disk: 'edited' })).toMatchObject(changed);
	});
	it('refuses no record at HEAD, an unreadable one, or a missing file', () => {
		expect(check({ record: null })).toEqual(missing);
		expect(check({ record: 'not json' })).toEqual(missing);
		expect(check({ disk: '' })).toEqual(missing);
	});
	it('refuses another path, a short commit id or a named commit with other bytes', () => {
		expect(check({ record: { path: 'other.json' } })).toMatchObject(changed);
		expect(check({ record: { commit: 'aaaaaaa' } })).toMatchObject(changed);
		expect(check({ record: { commit: 'HEAD' } })).toMatchObject(changed);
		expect(check({ at: 'other bytes' })).toMatchObject(changed);
	});
});
