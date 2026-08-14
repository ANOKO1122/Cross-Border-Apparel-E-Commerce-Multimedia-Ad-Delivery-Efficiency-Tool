import { describe, expect, it } from 'vitest'

import { invertCountrySelection, toggleAllCountries } from './countrySelection'

const countries = [{ code: 'US' }, { code: 'CA' }, { code: 'MX' }]

describe('country selection shortcuts', () => {
  it('全选按钮可再次点击取消全选', () => {
    expect(toggleAllCountries(['US'], countries)).toEqual(['US', 'CA', 'MX'])
    expect(toggleAllCountries(['US', 'CA', 'MX'], countries)).toEqual([])
  })

  it('反选只保留当前目录内未选择的国家', () => {
    expect(invertCountrySelection(['US'], countries)).toEqual(['CA', 'MX'])
    expect(invertCountrySelection(['US', 'UNKNOWN'], countries)).toEqual(['CA', 'MX'])
  })
})
