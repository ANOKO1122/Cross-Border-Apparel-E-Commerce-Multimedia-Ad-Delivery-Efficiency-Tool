const assert = require('node:assert/strict');
const test = require('node:test');

const { buildAdName } = require('./adName');

test('ad name omits the former fixed prefix', () => {
  const name = buildAdName({
    发布人: 'Mankit',
    产品批次名: '男装批次',
    素材形式: '拼图'
  }, { dateStr: '260806', sequence: 1 });

  assert.equal(name, 'Mankit-26080601-男装批次-拼图');
});

test('ad name appends a material ID only when provided', () => {
  const name = buildAdName({
    发布人: 'Mankit',
    产品批次名: '男装批次',
    素材形式: '轮播视频',
    materialId: 'Aa09'
  }, { dateStr: '260806', sequence: 12 });

  assert.equal(name, 'Mankit-26080612-男装批次-轮播视频-Aa09');
});
