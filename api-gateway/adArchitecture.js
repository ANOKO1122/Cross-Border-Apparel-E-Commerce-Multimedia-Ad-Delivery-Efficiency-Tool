function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function getAdArchitectureConfig(inputData = {}) {
  const enabled = Object.prototype.hasOwnProperty.call(inputData, '广告架构-系列模式') ||
    Object.prototype.hasOwnProperty.call(inputData, '广告架构-每广告组广告数') ||
    Object.prototype.hasOwnProperty.call(inputData, '广告架构-预算层级');
  const campaignMode = inputData['广告架构-系列模式'] === 'custom' ? 'custom' : 'all';
  return {
    enabled,
    campaignMode,
    adSetsPerCampaign: campaignMode === 'custom'
      ? positiveInteger(inputData['广告架构-每系列广告组数'], 1)
      : null,
    adsPerAdSet: positiveInteger(inputData['广告架构-每广告组广告数'], 1),
    budgetLevel: inputData['广告架构-预算层级'] === 'campaign' ? 'campaign' : 'adSet'
  };
}

function applyAdArchitecture(records) {
  const safeRecords = Array.isArray(records) ? records : [];
  if (safeRecords.length === 0) return [];

  const config = getAdArchitectureConfig(safeRecords[0]);
  const totalAdSets = Math.ceil(safeRecords.length / config.adsPerAdSet);
  const adSetsPerCampaign = config.campaignMode === 'custom'
    ? config.adSetsPerCampaign
    : Math.max(totalAdSets, 1);

  return safeRecords.map((record, index) => {
    const adSetIndex = Math.floor(index / config.adsPerAdSet);
    const adSetFirstRecord = safeRecords[adSetIndex * config.adsPerAdSet] || record;
    return {
      ...record,
      adArchitecture: {
        ...config,
        campaignIndex: Math.floor(adSetIndex / adSetsPerCampaign) + 1,
        adSetIndex: (adSetIndex % adSetsPerCampaign) + 1,
        adSetSequence: adSetIndex + 1,
        adSetNameSeedSpu: adSetFirstRecord['商品SPU'] || ''
      }
    };
  });
}

module.exports = { applyAdArchitecture, getAdArchitectureConfig };
