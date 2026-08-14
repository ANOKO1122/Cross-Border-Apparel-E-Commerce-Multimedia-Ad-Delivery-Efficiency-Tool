function asTrimmedString(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function buildAdName(inputData, { dateStr, sequence } = {}) {
  const publisher = asTrimmedString(inputData.发布人);
  const batchName = asTrimmedString(inputData['产品批次名']);
  const materialType = asTrimmedString(inputData['素材形式']) || '单图';
  const materialId = asTrimmedString(inputData.materialId);
  const baseAdName = `${publisher}-${dateStr}${String(sequence || 1).padStart(2, '0')}-${batchName}-${materialType}`;
  return materialId ? `${baseAdName}-${materialId}` : baseAdName;
}

module.exports = { buildAdName };
