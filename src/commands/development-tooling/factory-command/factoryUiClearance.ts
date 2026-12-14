// @harness-uid u_t4mk72yxla
export function isVaultClearance(part: string, target: string) {
	return (
		part === 'vault-chief' &&
		target === 'packages/hub/src/components/projects-sessions/VaultChief.svelte'
	);
}

// This slot deliberately renders only spacing. The host checks its DOM and
// geometry at every viewport before returning a successful tester result.
export function verifiedClearance(
	row: { part: string; target: string },
	input: {
		'part-tester-results': readonly {
			part: string;
			target: string;
			ok: boolean;
			passed: boolean;
		}[];
		'approved design': { item: string; planSha256: string };
		'visual fixture'?: { visualFixtureSha256: string; designBindingSha256: string };
	}
) {
	const design = input['approved design'];
	const fixture = input['visual fixture'];
	if (
		!isVaultClearance(row.part, row.target) ||
		design.item !== '8ag3qc' ||
		design.planSha256 !== '4236cdbc7f1327aee91a57f163f9a90fba5f5c74f0ec8c0ae02850b503f5bd97' ||
		fixture?.designBindingSha256 !==
			'e004835fdff63f3e6c830f87c006806f2c89dc63be149338e7c48f5e5bb849bf' ||
		fixture.visualFixtureSha256 !==
			'd89d8d549f344e5bb3d487f30acf75fbe079dd9f714b9a6861c81fbc8f57dd1f'
	)
		return false;
	const hits = input['part-tester-results'].filter(
		(r) => r.part === row.part && r.target === row.target
	);
	return hits.length === 1 && hits[0].ok && hits[0].passed;
}
