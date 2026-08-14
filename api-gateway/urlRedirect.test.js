const assert = require('node:assert/strict');
const test = require('node:test');

const { mergeRedirectProductIds } = require('./urlRedirect');

test('removes fixed product IDs already present in the row and keeps row order', () => {
  assert.deepEqual(mergeRedirectProductIds('1', '1\n2\n3'), ['1', '2', '3']);
  assert.deepEqual(mergeRedirectProductIds('2', '1\n2\n3'), ['2', '1', '3']);
  assert.deepEqual(mergeRedirectProductIds('3', '1\n2\n3'), ['3', '1', '2']);
});

test('deduplicates grouped and fixed IDs with supported separators', () => {
  assert.deepEqual(mergeRedirectProductIds('1,2,2', '2，3 3；4'), ['1', '2', '3', '4']);
});
