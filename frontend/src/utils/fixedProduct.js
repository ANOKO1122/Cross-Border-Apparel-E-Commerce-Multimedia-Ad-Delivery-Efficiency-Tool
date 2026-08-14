export const parseFixedProductValues = text => {
  const seen = new Set()
  return String(text || '')
  .split(/[\s,，、;；]+/)
  .map(value => value.trim())
  .filter(Boolean)
  .filter(value => {
    if (seen.has(value)) return false
    seen.add(value)
    return true
  })
}

export const parseFixedProductSpus = parseFixedProductValues
export const parseFixedProductIds = parseFixedProductValues
