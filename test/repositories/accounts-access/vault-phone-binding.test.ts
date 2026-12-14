import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { VaultPhoneBindingRepository } from '../../../src/repositories/accounts-access/VaultPhoneBindingRepository';

let directory = '';
let file = '';
const first = { id: 'phone-one', role: 'approver', signingKey: 'A'.repeat(87) } as const;
const second = { id: 'phone-two', role: 'approver', signingKey: 'B'.repeat(87) } as const;

beforeEach(() => {
	directory = mkdtempSync(join(tmpdir(), 'phone-binding-'));
	file = join(directory, 'phone.json');
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

test('VaultPhoneBindingRepository has no phone before the first bind', () => {
	expect(new VaultPhoneBindingRepository(file).find()).toBeUndefined();
});

test('VaultPhoneBindingRepository keeps the first phone and ignores later ones', () => {
	expect(new VaultPhoneBindingRepository(file).save(first)).toEqual(first);
	expect(new VaultPhoneBindingRepository(file).save(second)).toEqual(first);
	expect(new VaultPhoneBindingRepository(file).find()).toEqual(first);
	expect(statSync(file).mode & 0o777).toBe(0o600);
	expect(readdirSync(directory)).toEqual(['phone.json']);
});

test('VaultPhoneBindingRepository refuses a damaged binding instead of rebinding', () => {
	writeFileSync(file, '{"id":"phone-one"', { mode: 0o600 });
	const repository = new VaultPhoneBindingRepository(file);
	expect(() => repository.find()).toThrow('The bound phone record is unreadable.');
	expect(() => repository.save(second)).toThrow('The bound phone record is unreadable.');
});

test('a restart after linking the upgrade keeps the first decision pin even against competing keys', () => {
	const bound = { ...first, decisionKey: 'first-pin' };
	new VaultPhoneBindingRepository(file).save(first);
	writeFileSync(file + '.upgrade', JSON.stringify(bound), { mode: 0o600 });
	const restarted = new VaultPhoneBindingRepository(file);
	expect(restarted.find()).toEqual(bound);
	expect(restarted.save({ ...first, decisionKey: 'other-pin' })).toEqual(bound);
	expect(restarted.save({ ...second, decisionKey: 'other-pin' })).toEqual(bound);
	rmSync(file);
	expect(restarted.find()).toBeUndefined();
});

test('an upgrade for another polling key cannot change a legacy binding', () => {
	new VaultPhoneBindingRepository(file).save(first);
	writeFileSync(file + '.upgrade', JSON.stringify({ ...second, decisionKey: 'wrong' }));
	expect(() => new VaultPhoneBindingRepository(file).find()).toThrow('unreadable');
});
