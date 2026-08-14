/**
 * RPC 契约定义
 * 融合平台通过 bridge RPC 向 FB 平台宿主请求数据
 */

export const RPC_METHODS = {
  // 当前用户可见的专辑/投放店铺
  SHOPS_LIST: 'shops.list',

  // 专辑搜索
  COLLECTIONS_SEARCH: 'collections.search',

  // 按店铺和 SPU 匹配固定商品 ID
  PRODUCTS_RESOLVE_BY_SPUS: 'products.resolveBySpus',

  // 按专辑/投放店铺和 SPU 匹配普通商品 ID、图片
  PRODUCTS_RESOLVE_DETAILS_BY_SPUS: 'products.resolveDetailsBySpus',

  // 当前用户在指定店铺下可用且配置完整的广告账户
  AD_ACCOUNTS_LIST: 'adAccounts.list',
  
  // 受众包
  AUDIENCE_PRESETS_LIST: 'audiencePresets.list',
  AUDIENCE_PRESETS_CREATE: 'audiencePresets.create',
  AUDIENCE_PRESETS_UPDATE: 'audiencePresets.update',
  AUDIENCE_PRESETS_DELETE: 'audiencePresets.delete',
  
  // 广告文案包
  COPY_PRESETS_LIST: 'copyPresets.list',
  COPY_PRESETS_CREATE: 'copyPresets.create',
  COPY_PRESETS_UPDATE: 'copyPresets.update',
  COPY_PRESETS_DELETE: 'copyPresets.delete'
}

/**
 * 验证 RPC 方法是否在允许列表中
 */
export function isValidRPCMethod(method) {
  return Object.values(RPC_METHODS).includes(method)
}
