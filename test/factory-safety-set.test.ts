import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { safetySet } from '../scripts/shared-checks/TestFactory/checkUnitLight';

/** The first list, one short hash a test. Remove lines as tests go; never add one. */
const sealed = new Set(
	`005f29af23 012dfb61d2 037f368d15 0564637504 05bab3e42f 07cde98f55 0a9188776b 0b324a1559
	0e6e81f026 1157b50f55 1220d7dcee 12702c5831 15d91c82f1 15dc3ed8cd 1809e1675c 1917c78e70
	19557c5e7d 1cba9274dd 1ea1059ae1 2237187b77 2490f176ea 2990c04779 2ba2d1c52d 2ec713f442
	2ed7fb3560 2f0fc6d625 2f4179ceb1 310fa7eef6 314281f54f 316ad3fc25 352043e8fb 38ce27b2d9
	39c6696fe2 3c64722c1e 40eb1e738d 42510968ba 430e1ea37b 43e88a185c 45282ec8ef 467aeb499f
	479e8f311a 47beb6ca68 482ddb450b 49bed90bd9 4c6c255ac3 4e16b68181 4e417e08f7 4e91e2fee2
	4f108b4cef 4f10fca474 4f84403a81 4ff1e55223 5327915204 55770696c1 56c0c5e79a 588900ac4d
	5903538182 5c6da0707f 5dfd5939a2 5e36181cd4 5f62b60c2a 5f8f2df710 6069270520 61a55bc5fe
	63eacfa164 64500a886e 66900bea28 66d4d30f6a 6982f3491f 6a8854ae5c 6ef1b73506 6f2493e15d
	722e4879d6 73a7269a8b 754b5f3373 77ba774626 79b59b1898 7a3043bd3a 7bc7afd094 7c389cc414
	7cdf8ff095 7d1c9c56fc 7d5ec910ed 7f06a41a75 810b270f4a 82052ac30a 82ddefce11 86d50fee75
	86e6209a1e 8741d2a14d 8ba973329f 8c47670105 8c6a0aeda1 8d61d9c4f5 8f2b58eb6e 9555f8de7f
	960619e21b 979a4aea7c 97b07282fb 98d3dbce15 99c025daf6 9bc6f882a9 9cd0eb6dfb 9e3801948c
	9e75e81db1 a05fbe86c8 a243acebcc a30adf48e5 a65d8dd6ea a6c9ea25b6 a7390d9a2b a7ae0b3626
	a7f29a2281 a856b51f32 a8b02c2f53 aace965e38 ad21b996d8 aea1d6e9e9 b066175921 b0b0296d02
	b183eaf663 b49cc9b98c b4cbb97bab b9c977e287 bba80a65bb bd5607be3c beb86e723f bebb0499b6
	bf068dde0d bfec826afe c06d209320 c1f674ecca c2f8998896 c41ef6ff93 c4f4d338d0 c62cec8d8d
	c8192df3a0 ca38e9d4ce cbcf0aa00d cd52a9e430 ce9cac3f82 cea88957ea d01f58dc7b d08b660ea0
	d56250a38b d616406e50 d7ef2e0ec3 d92c7bf6ce dacb1af9cb dc8a257176 dcdadbb548 e0880289ee
	e0f6560c43 e3f77813ff e40b86c302 e565213544 e815bf9898 ebeb7c459c ec244d7e78 f03c7ba274
	f62342d971 fa125f3bda fae525648b fc6e26af63 fd2653f0f2`.split(/\s+/)
);
const seal = (test: string) => createHash('sha256').update(test).digest('hex').slice(0, 10);

it('only shrinks, and names each test once', () => {
	const tests = safetySet();
	expect(tests.filter((test) => !sealed.has(seal(test)))).toEqual([]);
	expect(new Set(tests).size).toBe(tests.length);
});

it('names no test that is gone', () => {
	expect(safetySet().filter((test) => !existsSync(test))).toEqual([]);
});
