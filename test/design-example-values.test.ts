import { expect, test } from 'vitest';
import {
	checkExamples,
	checkNoPlaceholders,
	placeholders,
	readableText
} from '../src/commands/development-tooling/build-command/designExampleValues';

const item = (text: string) => ({ kind: 'text' as const, text });

test('placeholders reads every way source writes a template slot, each once', () => {
	expect(placeholders('{computer name}')).toEqual(['{computer name}']);
	expect(placeholders('CPU {cpu}% / {cpu target}% · {cpu}%')).toEqual(['{cpu}', '{cpu target}']);
	expect(placeholders('Steps · [done] of [total] complete')).toEqual(['[done]', '[total]']);
	expect(placeholders('<broker name> · <count> saved')).toEqual(['<broker name>', '<count>']);
	expect(placeholders('Hello ${user.name}, {{ count }} left')).toEqual([
		'${user.name}',
		'{ count }}'
	]);
	// Values a person reads are not slots: numbers in brackets, lone braces, plain text.
	for (const text of ['CPU 42% / 80% target', 'Step [1] of [12]', 'a { b', '{}', '412 of 500 runs'])
		expect(placeholders(text)).toEqual([]);
});

test('checkExamples refuses an inventory that lists slots and names each held item', () => {
	expect(() => checkExamples([item('Mac Studio'), item('Stop session')])).not.toThrow();
	const listed = [item('{computer name}'), item('Stop session'), item('From {origin}')];
	expect(() => checkExamples(listed)).toThrow(
		'2 of 3 content items hold a placeholder: "{computer name}"; "From {origin}": write each with the realistic example value'
	);
	const many = Array.from({ length: 14 }, (_, i) => item('{slot ' + i + '}'));
	let failure = '';
	try {
		checkExamples(many);
	} catch (error) {
		failure = (error as Error).message;
	}
	expect(failure).toContain('14 of 14 content items');
	expect(failure).toContain('"{slot 11}"');
	expect(failure).not.toContain('"{slot 12}"');
});

test('readableText keeps what a person reads or hears and drops style, script and comments', () => {
	const html =
		'<!-- {note} --><style>:root{--ink:#111}body{margin:0}</style><script>var a={b:1}</script>' +
		'<template>{hidden}</template><body><h1 title="{tip}">Mac Studio</h1><p>&lt;broker name&gt;</p>' +
		'<button aria-label=\'Stop {name}\'>Stop</button><input placeholder="[search]" value="42"></body>';
	const text = readableText(html);
	expect(text).toContain('Mac Studio');
	expect(placeholders(text)).toEqual(['<broker name>', '{tip}', '{name}', '[search]']);
});

test('checkNoPlaceholders refuses a slot the drawing shows unless the inventory holds that text', () => {
	const texts = ['Mac Studio', 'Tags [Beta]'];
	const page = (body: string) => '<style>p{margin:0}</style><body>' + body + '</body>';
	expect(() =>
		checkNoPlaceholders('desktop', page('<p>Mac Studio</p><p>Tags [beta]</p>'), texts)
	).not.toThrow();
	expect(() => checkNoPlaceholders('phone', page('<p>From {origin}</p>'), texts)).toThrow(
		'phone artboard: the drawing shows 1 placeholder: "{origin}".'
	);
	expect(() =>
		checkNoPlaceholders(
			'desktop',
			page('<p>{a}</p><i aria-label="[b]"></i><p>&lt;broker name&gt;</p>'),
			texts
		)
	).toThrow('desktop artboard: the drawing shows 3 placeholders: "{a}"; "<broker name>"; "[b]".');
});

test('checkExamples refuses fixture prefixes, placeholder names, repeated timestamps and filler hashes', () => {
	const realistic = [
		item('Atlas Sync'),
		item('Pick a name for the Birch beta'),
		item('updated 12 min ago'),
		item('updated 1 h ago'),
		item('updated 3 h ago'),
		item('8f3c21a'),
		item('Daniel')
	];
	expect(() => checkExamples(realistic)).not.toThrow();
	expect(() => checkExamples([item('Alpha'), item('Beta')])).toThrow(
		/fixture content.*"Alpha".*"Beta"/
	);
	expect(() => checkExamples([item('Project Beta')])).toThrow(/fixture content.*"Project Beta"/);
	expect(() =>
		checkExamples([
			item('synthetic-sync'),
			item('example-project'),
			item('test-repo'),
			item('Ada Example'),
			item('aaaaaa')
		])
	).toThrow(
		/fixture content.*"synthetic-sync".*"example-project".*"test-repo".*"Ada Example".*"aaaaaa"/
	);
	expect(() =>
		checkExamples([
			item('updated 20 Nov, 10:00'),
			item('updated 20 Nov, 10:00'),
			item('updated 20 Nov, 10:00')
		])
	).toThrow(/fixture content.*20 Nov, 10:00 \(x3\)/i);
});

test('checkNoPlaceholders refuses fixture content in artboards while allowing realistic data', () => {
	const page = (body: string) =>
		'<style>:root{--paper:#ffffff}p{margin:0}</style><body>' + body + '</body>';
	expect(() =>
		checkNoPlaceholders(
			'desktop',
			page(
				'<p>Atlas Sync</p><p>Pick a name for the Birch beta</p><p>12 min ago</p><p>1 h ago</p><p>3 h ago</p><p>8f3c21a</p>'
			),
			['Atlas Sync', 'Pick a name for the Birch beta']
		)
	).not.toThrow();
	expect(() =>
		checkNoPlaceholders('desktop', page('<p>Alpha activity</p><p>Beta</p>'), [
			'Alpha activity',
			'Beta'
		])
	).toThrow(/fixture content.*"Alpha".*"Beta"/);
	expect(() =>
		checkNoPlaceholders(
			'desktop',
			page(
				'<p>synthetic-computer</p><p>Ada Example</p><p>aaaaaa</p>' +
					'<p>20 Nov, 10:00</p><p>20 Nov, 10:00</p><p>20 Nov, 10:00</p>'
			),
			['synthetic-computer', 'Ada Example', 'aaaaaa', '20 Nov, 10:00']
		)
	).toThrow(/fixture content.*"synthetic-computer".*"Ada Example".*"aaaaaa"/);
});
