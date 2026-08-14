const assert = require('node:assert/strict');
const test = require('node:test');

const { buildAdSetName } = require('./adSetName');

test('ad set name uses regions when countries are empty', () => {
  const name = buildAdSetName({
    投放国家: '',
    投放区域: 'eea,nafta',
    '最小年龄': '18',
    '最大年龄': '35'
  }, { dateStr: '260724', sequence: 10 });

  assert.equal(name, 'test-260724-eea,nafta-1835-10');
});

test('ad set name uses all countries without requiring a region', () => {
  const countries = 'US,CA,DK,IS,HU,LU,CY,AT,GR,DE,IT,NO,BE,FR,IE,SE,FI,GB,NL,PT,ES,AU,JP,KR,SG,MX,BR,AR,CL,CO,PE,ZA,EG,NG,KE,MA,IL,AE,SA,TR,UA,PL,CZ,SK,CH,NZ,DZ,BG,HR,EE,LV,LT,MT,RO,SI,LI';
  const name = buildAdSetName({
    投放国家: countries,
    投放区域: '',
    '建议受众-最小年龄': '13',
    '建议受众-最大年龄': '13'
  }, { dateStr: '260724', sequence: 9 });

  assert.equal(name, `test-260724-${countries}-1313-9`);
});

test('ad set name keeps the existing countries plus region format', () => {
  const name = buildAdSetName({
    投放国家: 'US,CA,LI',
    投放区域: 'EEA',
    '最小年龄': '13',
    '最大年龄': '13'
  }, { dateStr: '260724', sequence: 9 });

  assert.equal(name, 'test-260724-US,CA,LIeea-1313-9');
});

test('new architecture keeps fallback SPU names unique by ad set sequence', () => {
  const name = buildAdSetName({ 商品SPU: 'SPU-001' }, {
    dateStr: '260724',
    sequence: 3,
    includeFallbackSequence: true
  });

  assert.equal(name, 'test-SPU-001_AdSet-3');
});
