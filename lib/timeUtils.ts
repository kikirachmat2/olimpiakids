/**
 * Shared time parsing, formatting, and CSV parsing utilities.
 */

export function parseTimerToMs(raw: string | null | undefined): number | null {
  if (!raw) return null
  const s = String(raw).trim().replace(/,/g, '.').replace(/[sS"']/g, '')
  if (!s || s === '--.--.--' || s === '-' || s.toUpperCase() === 'DNF' || s === '--') return null

  let result: number | null = null
  if (s.includes(':')) {
    const cParts = s.split(':')
    if (cParts.length === 2) {
      const min = parseInt(cParts[0], 10)
      const secCs = cParts[1].split('.')
      if (secCs.length === 2) {
        const sec = parseInt(secCs[0], 10)
        const csStr = secCs[1]
        const cs =
          csStr.length === 1
            ? parseInt(csStr, 10) * 100
            : csStr.length === 2
            ? parseInt(csStr, 10) * 10
            : parseInt(csStr.substring(0, 3), 10)
        result = (min * 60 + sec) * 1000 + cs
      } else {
        const sec = parseInt(cParts[1], 10)
        result = (min * 60 + sec) * 1000
      }
    } else if (cParts.length === 3) {
      const p0 = parseInt(cParts[0], 10)
      const p1 = parseInt(cParts[1], 10)
      const p2Str = cParts[2]
      const cs =
        p2Str.length === 1
          ? parseInt(p2Str, 10) * 100
          : p2Str.length === 2
          ? parseInt(p2Str, 10) * 10
          : parseInt(p2Str.substring(0, 3), 10)
      result = (p0 * 60 + p1) * 1000 + cs
    }
  } else {
    const parts = s.split('.')
    if (parts.length === 3) {
      const min = parseInt(parts[0], 10)
      const sec = parseInt(parts[1], 10)
      const csStr = parts[2]
      const cs =
        csStr.length === 1
          ? parseInt(csStr, 10) * 100
          : csStr.length === 2
          ? parseInt(csStr, 10) * 10
          : parseInt(csStr.substring(0, 3), 10)
      result = (min * 60 + sec) * 1000 + cs
    } else if (parts.length === 2) {
      const sec = parseInt(parts[0], 10)
      const csStr = parts[1]
      const cs =
        csStr.length === 1
          ? parseInt(csStr, 10) * 100
          : csStr.length === 2
          ? parseInt(csStr, 10) * 10
          : parseInt(csStr.substring(0, 3), 10)
      result = sec * 1000 + cs
    } else if (parts.length === 1) {
      const n = parseInt(parts[0], 10)
      result = isNaN(n) ? null : n * 1000
    }
  }

  return result === null || isNaN(result) ? null : result
}

export function formatStopwatchMMSSCC(ms: number): string {
  const safeMs = ms < 0 || isNaN(ms) ? 0 : ms
  const totalSeconds = Math.floor(safeMs / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  const centiseconds = Math.floor((safeMs % 1000) / 10)
  const pad = (n: number) => (n < 10 ? '0' + n : String(n))
  return `${pad(minutes)}:${pad(seconds)}.${pad(centiseconds)}`
}

export function parseCsvLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current)
  return result
}
