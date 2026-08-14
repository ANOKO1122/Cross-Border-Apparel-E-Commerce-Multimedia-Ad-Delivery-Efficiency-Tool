const assert = require('node:assert/strict');
const test = require('node:test');

const { applyAdArchitecture, getAdArchitectureConfig } = require('./adArchitecture');

test('default architecture keeps all ads in one campaign with one ad per ad set', () => {
  const result = applyAdArchitecture([{}, {}, {}]);

  assert.deepEqual(result.map(row => row.adArchitecture.campaignIndex), [1, 1, 1]);
  assert.deepEqual(result.map(row => row.adArchitecture.adSetSequence), [1, 2, 3]);
  assert.equal(result[0].adArchitecture.budgetLevel, 'adSet');
});

test('custom architecture groups 11 ads as 3 ad sets by 2 ads', () => {
  const rows = Array.from({ length: 11 }, () => ({
    '广告架构-系列模式': 'custom',
    '广告架构-每系列广告组数': 3,
    '广告架构-每广告组广告数': 2,
    '广告架构-预算层级': 'campaign'
  }));
  const result = applyAdArchitecture(rows);

  assert.deepEqual(result.map(row => row.adArchitecture.campaignIndex), [1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2]);
  assert.deepEqual(result.map(row => row.adArchitecture.adSetSequence), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
  assert.equal(result[0].adArchitecture.budgetLevel, 'campaign');
});

test('invalid values fall back to safe positive defaults', () => {
  assert.deepEqual(getAdArchitectureConfig({
    '广告架构-系列模式': 'custom',
    '广告架构-每系列广告组数': 0,
    '广告架构-每广告组广告数': -2
  }), {
    enabled: true,
    campaignMode: 'custom',
    adSetsPerCampaign: 1,
    adsPerAdSet: 1,
    budgetLevel: 'adSet'
  });
});
