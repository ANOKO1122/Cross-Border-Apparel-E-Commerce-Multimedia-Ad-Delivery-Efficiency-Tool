function parseRedirectProductIds(value) {
  return String(value || '')
    .split(/[\s,，、;；]+/)
    .map(id => id.trim())
    .filter(Boolean);
}

function mergeRedirectProductIds(productIds, fixedProductIds) {
  return [...new Set([
    ...parseRedirectProductIds(productIds),
    ...parseRedirectProductIds(fixedProductIds)
  ])];
}

module.exports = {
  mergeRedirectProductIds,
  parseRedirectProductIds
};
