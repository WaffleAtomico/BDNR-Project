const dateFormatter = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' })
const numberFormatter = new Intl.NumberFormat('es-MX', { notation: 'compact' })

export function formatDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : dateFormatter.format(date)
}

export function formatNumber(value) {
  return typeof value === 'number' ? numberFormatter.format(value) : value ?? '0'
}
