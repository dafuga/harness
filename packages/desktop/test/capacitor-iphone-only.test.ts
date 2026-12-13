import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import config from '../capacitor.config';

const root = resolve(import.meta.dirname, '..');
const project = readFileSync(resolve(root, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
const plist = readFileSync(resolve(root, 'ios/App/App/Info.plist'), 'utf8');

test('the iOS shell targets iPhone only, in every build configuration', () => {
	const families = [...project.matchAll(/TARGETED_DEVICE_FAMILY = "([^"]+)"/g)].map(
		(match) => match[1]
	);
	expect(families.length).toBeGreaterThan(0);
	expect(families).toEqual(families.map(() => '1'));
	const bundles = [...project.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map(
		(match) => match[1]
	);
	expect(bundles.length).toBeGreaterThan(0);
	expect(bundles).toEqual(bundles.map(() => 'com.dafuga.harness'));
});

test('the shell loads only the bundled build, never a server address', () => {
	expect(config.appId).toBe('com.dafuga.harness');
	expect(config.webDir).toBe('build');
	expect(config.server).toBeUndefined();
	expect(config.ios?.contentInset).toBe('never');
});

test('the native pairing and vault prompts are declared in the plist', () => {
	expect(plist).toContain('NSCameraUsageDescription');
	expect(plist).toContain('NSFaceIDUsageDescription');
});
