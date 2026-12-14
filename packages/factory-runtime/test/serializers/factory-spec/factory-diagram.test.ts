import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	FactoryDiagramSerializer,
	renderFactoryDiagram
} from '../../../src/serializers/factory-spec/FactoryDiagramSerializer';
import type { FactorySpec } from '../../../src/validators/factory-spec/FactorySpec.types';

const fixturesDir = join(import.meta.dirname, '../../../fixtures');

function loadFixture(name: string): FactorySpec {
	return JSON.parse(readFileSync(join(fixturesDir, name), 'utf8')) as FactorySpec;
}

describe('FactoryDiagramSerializer', () => {
	const serializer = new FactoryDiagramSerializer();

	it('renders the DoorLock factory line with placements', () => {
		const spec = loadFixture('door-lock.factory.json');
		const diagram = serializer.serialize(spec);
		expect(diagram).toMatchInlineSnapshot(`
			"flowchart LR
			  verifyPin["verifyPin (code) · server"]
			  actuateBolt["actuateBolt (code) · host:door-controller"]
			  recordEvent["recordEvent (code) · server"]
			  verifyPin --> actuateBolt
			  actuateBolt --> recordEvent
			"
		`);
	});

	it('renders the Nudge talks to Mom factory line with parallel group, join, AI step, and placements', () => {
		const spec = loadFixture('nudge-talks-to-mom.factory.json');
		const diagram = renderFactoryDiagram(spec);
		expect(diagram).toMatchInlineSnapshot(`
			"flowchart LR
			  checkEligibility["checkEligibility (code) · server"]
			  sendGuardianSms["sendGuardianSms (code) · server"]
			  rememberPersonProfile["rememberPersonProfile (code) · server"]
			  liveConversation(["liveConversation (ai: grok-voice-realtime) · server"])
			  settleCallOutcome["settleCallOutcome (code) · server"]
			  subgraph group_prepareWhileRinging["Parallel: prepareWhileRinging (static, max 2)"]
			    dialRecipient["dialRecipient (code) · server"]
			    loadCallContext["loadCallContext (code) · server"]
			  end
			  checkEligibility --> dialRecipient
			  checkEligibility --> loadCallContext
			  dialRecipient -->|join| liveConversation
			  loadCallContext -->|join| liveConversation
			  liveConversation --> settleCallOutcome
			"
		`);
	});
});
