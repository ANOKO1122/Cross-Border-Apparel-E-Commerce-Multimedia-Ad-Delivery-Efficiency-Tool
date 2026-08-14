export function toggleAllCountries(selectedCodes, countries) {
  const availableCodes = (Array.isArray(countries) ? countries : []).map(country => country.code)
  const selected = new Set(Array.isArray(selectedCodes) ? selectedCodes : [])
  const allSelected = availableCodes.length > 0 && availableCodes.every(code => selected.has(code))
  return allSelected ? [] : availableCodes
}

export function invertCountrySelection(selectedCodes, countries) {
  const selected = new Set(Array.isArray(selectedCodes) ? selectedCodes : [])
  return (Array.isArray(countries) ? countries : [])
    .map(country => country.code)
    .filter(code => !selected.has(code))
}
