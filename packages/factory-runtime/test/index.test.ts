import { describe, expect, it } from 'vitest';
import {
	FactoryDiagramSerializer,
	FactorySpecValidator,
	MILESTONE_2_RESERVED_KEYS,
	renderFactoryDiagram,
	validateFactorySpec
} from '../src/index';

describe('factory-runtime exports', () => {
	it('exports validator, diagram renderer, and Milestone 2 reserved keys', () => {
		expect(typeof FactorySpecValidator).toBe('function');
		expect(typeof validateFactorySpec).toBe('function');
		expect(typeof FactoryDiagramSerializer).toBe('function');
		expect(typeof renderFactoryDiagram).toBe('function');
		expect(MILESTONE_2_RESERVED_KEYS.locks).toBeDefined();
	});
});
