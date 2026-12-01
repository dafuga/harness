// @harness-uid u_h2cj5iwl23

/** The separate facts one Assert line states, in order. */
export function assertFacts(assert: string): string[] {
	return assert
		.split(/;\s+|\.\s+(?=[A-Z`"'#[])|,?\s+and\s+/)
		.map((fact) => fact.trim().replace(/\.$/, ''))
		.filter((fact) => fact.length > 3);
}

/** After two failed attempts a row with several facts is asked for one expect per fact, in order. */
export function factLines(assert: string, failedAttempt = 0): string[] {
	const facts = assertFacts(assert);
	if (failedAttempt < 2 || facts.length < 2) return [];
	return [
		'',
		'The Assert line states ' +
			facts.length +
			' facts. After the Arrange and Call statements write one expect per numbered fact, in order, nothing else (when two numbered items are halves of one fact, one expect covers both):',
		...facts.map((fact, index) => index + 1 + '. ' + fact)
	];
}
