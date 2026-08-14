function asTrimmedString(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function getAdSetLocation(inputData) {
  const countries = asTrimmedString(inputData.投放国家);
  const regions = asTrimmedString(inputData.投放区域).toLowerCase();
  return countries && regions ? `${countries}${regions}` : countries || regions;
}

function buildAdSetName(inputData, { dateStr, sequence, includeFallbackSequence = false } = {}) {
  const location = getAdSetLocation(inputData);
  const minAge = asTrimmedString(inputData['建议受众-最小年龄'] || inputData['最小年龄']);
  const maxAge = asTrimmedString(inputData['建议受众-最大年龄'] || inputData['最大年龄']);

  if (location && minAge) {
    const ageRange = maxAge ? `${minAge}${maxAge}` : minAge;
    return `test-${dateStr}-${location}-${ageRange}-${sequence}`;
  }

  const spu = asTrimmedString(inputData.商品SPU);
  if (!spu) return '';
  return includeFallbackSequence ? `test-${spu}_AdSet-${sequence}` : `test-${spu}_AdSet`;
}

module.exports = { buildAdSetName, getAdSetLocation };
