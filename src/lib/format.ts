export function pct(x: number, digits = 0): string {
  const v = x * 100
  if (v > 0 && v < 0.1) return '<0.1%'
  if (v < 100 && v > 99.9) return '>99.9%'
  return `${v.toFixed(v < 10 && digits === 0 ? 1 : digits).replace(/\.0$/, '')}%`
}

export function count(x: number): string {
  if (!Number.isFinite(x) || x >= 1e12) return 'more than a trillion'
  if (x >= 1e9) return `${(x / 1e9).toFixed(x >= 1e10 ? 0 : 1)} billion`
  if (x >= 1e6) return `${(x / 1e6).toFixed(x >= 1e7 ? 0 : 1)} million`
  return Math.round(x).toLocaleString('en-US')
}

export function plural(n: number, unit: string): string {
  return `${count(n)} ${unit}${Math.round(n) === 1 ? '' : 's'}`
}

/** "about 3.5 years" for long records measured in calendar periods. */
export function duration(n: number, unit: string, periodsPerYear: number | null): string {
  if (!Number.isFinite(n)) return 'no length would be enough'
  if (periodsPerYear && n / periodsPerYear >= 2) {
    const years = n / periodsPerYear
    return `${years >= 10 ? Math.round(years) : years.toFixed(1).replace(/\.0$/, '')} years`
  }
  return plural(n, unit)
}
