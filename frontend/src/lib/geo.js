const R = 6371.0088
const rad = (d) => (d * Math.PI) / 180

export function haversineKm(a, b) {
  const dLat = rad(b[0] - a[0])
  const dLon = rad(b[1] - a[1])
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, h)))
}

export function interpolateAlong(corridor, fraction) {
  if (!corridor?.length) return null
  if (corridor.length === 1 || fraction <= 0) return { lat: corridor[0][0], lng: corridor[0][1] }
  if (fraction >= 1) {
    const last = corridor[corridor.length - 1]
    return { lat: last[0], lng: last[1] }
  }
  const segs = []
  let total = 0
  for (let i = 0; i < corridor.length - 1; i += 1) {
    const d = haversineKm(corridor[i], corridor[i + 1])
    segs.push(d)
    total += d
  }
  const target = fraction * (total || 1)
  let travelled = 0
  for (let i = 0; i < segs.length; i += 1) {
    if (travelled + segs[i] >= target) {
      const t = segs[i] ? (target - travelled) / segs[i] : 0
      const a = corridor[i]
      const b = corridor[i + 1]
      return { lat: a[0] + (b[0] - a[0]) * t, lng: a[1] + (b[1] - a[1]) * t }
    }
    travelled += segs[i]
  }
  const last = corridor[corridor.length - 1]
  return { lat: last[0], lng: last[1] }
}

export function corridorLengthKm(corridor) {
  if (!corridor || corridor.length < 2) return 0
  let total = 0
  for (let i = 0; i < corridor.length - 1; i += 1) total += haversineKm(corridor[i], corridor[i + 1])
  return total
}

export const SCALE = 1.12 // road distance vs straight-line approximation factor
