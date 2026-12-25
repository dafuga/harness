export async function executeLandWave(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; registry: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
 const allowed: string[] = ['INVALID_BUILD_REQUEST', 'TRACKER_ITEM_NOT_FOUND', 'RECEIPT_NOT_FOUND', 'BUDGET_CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'PART_REVIEW_FAILED', 'TEST_FACTORY_FAILED', 'BUILD_CANCELLED'];
 function fail(code: string, message: string): Error { const err = new Error(message) as Error & { code: string }; err.code = code; return err; }
 function normalize(error: unknown, fallback: string): Error { if (error && typeof error === 'object') { const maybe = error as { code?: unknown; message?: unknown }; const codeValue = maybe.code; const messageValue = maybe.message; if (typeof codeValue === 'string' && allowed.indexOf(codeValue) !== -1) { if (error instanceof Error) { return error; } return fail(codeValue, typeof messageValue === 'string' ? messageValue : fallback); } if (typeof messageValue === 'string' && messageValue.length > 0) { return fail(fallback, messageValue); } } return fail(fallback, 'outside action failed'); }
 if (!input || typeof input !== 'object') { throw fail('INVALID_BUILD_REQUEST', 'input is required'); }
 const partReview = input['part-review-result'];
 const moduleTest = input['module-test-result'];
 const uiPartCode = input['ui-part-code'];
 if (partReview === undefined || partReview === null) { throw fail('INVALID_BUILD_REQUEST', 'part-review-result is required'); }
 if (moduleTest === undefined || moduleTest === null) { throw fail('INVALID_BUILD_REQUEST', 'module-test-result is required'); }
 if (uiPartCode === undefined || uiPartCode === null) { throw fail('INVALID_BUILD_REQUEST', 'ui-part-code is required'); }
 if (typeof uiPartCode !== 'string' || uiPartCode.trim().length === 0) { throw fail('INVALID_BUILD_REQUEST', 'ui-part-code must be a non-empty string'); }
 if (typeof partReview !== 'object') { throw fail('INVALID_BUILD_REQUEST', 'part-review-result must be an object'); }
 if (typeof moduleTest !== 'object') { throw fail('INVALID_BUILD_REQUEST', 'module-test-result must be an object'); }
 const review = partReview as Record<string, unknown>;
 if (review['ok'] === false || review['passed'] === false) { throw fail('PART_REVIEW_FAILED', 'part review failed'); }
 if (review['passed'] !== true && review['ok'] !== true) { throw fail('PART_REVIEW_FAILED', 'part review did not pass'); }
 const testResult = moduleTest as Record<string, unknown>;
 if (testResult['ok'] === false || testResult['passed'] === false) { throw fail('MODULE_UNIT_TESTS_FAILED', 'module unit tests failed'); }
 if (testResult['passed'] !== true && testResult['ok'] !== true) { throw fail('MODULE_UNIT_TESTS_FAILED', 'module unit tests did not pass'); }
 const results = Array.isArray(review['results']) ? (review['results'] as unknown[]) : [];
 const parts: string[] = [];
 let target: string | undefined;
 for (const entry of results) { if (!entry || typeof entry !== 'object') { continue; } const rec = entry as Record<string, unknown>; if (rec['testerPassed'] === false || rec['eyeReviewPassed'] === false || rec['passed'] === false || rec['ok'] === false) { throw fail('PART_REVIEW_FAILED', 'a UI part failed review'); } const partValue = rec['part']; if (typeof partValue === 'string' && partValue.trim().length > 0) { const name = partValue.trim(); if (parts.indexOf(name) === -1) { parts.push(name); } } const targetValue = rec['target']; if (!target && typeof targetValue === 'string' && targetValue.trim().length > 0) { target = targetValue.trim(); } }
 if (parts.length === 0) { throw fail('INVALID_BUILD_REQUEST', 'no UI parts found in part-review-result'); }
 if (!deps || typeof deps.git !== 'function' || typeof deps.registry !== 'function') { throw fail('INVALID_BUILD_REQUEST', 'git and registry deps are required'); }
 const initial = input['initial-receipt'] as Record<string, unknown> | undefined;
 const branch = initial?.branch;
 if (typeof branch !== 'string' || !/^build\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch) || branch.includes('..')) throw fail('INVALID_BUILD_REQUEST', 'only a build/ branch may be pushed');
 const remote = 'origin';
 let gitResult: Record<string, unknown>;
 try { gitResult = await deps.git('push-branch', { branch: branch, remote: remote }); } catch (error) { throw normalize(error, 'BUILD_CANCELLED'); }
 if (!gitResult || typeof gitResult !== 'object' || gitResult['ok'] !== true || (gitResult.branch !== undefined && gitResult.branch !== branch)) { throw fail('BUILD_CANCELLED', 'git push-branch failed'); }
 const landedBranch = typeof gitResult['branch'] === 'string' && (gitResult['branch'] as string).trim().length > 0 ? (gitResult['branch'] as string) : branch;
 let registryResult: Record<string, unknown>;
 try { registryResult = await deps.registry('update', { parts: parts }); } catch (error) { throw normalize(error, 'BUILD_CANCELLED'); }
 if (!registryResult || typeof registryResult !== 'object' || registryResult['ok'] !== true) { throw fail('BUILD_CANCELLED', 'registry update failed'); }
 const updated = typeof registryResult['updated'] === 'number' ? registryResult['updated'] : parts.length;
 const landedParts: Record<string, unknown> = { branch: landedBranch, remote: remote, target: target ? target : landedBranch, parts: parts, updated: updated };
 return { 'landed-parts': landedParts };
 }