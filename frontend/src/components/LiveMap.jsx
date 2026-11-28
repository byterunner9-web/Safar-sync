import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const ICONS = {
  truck: `<div style="background:#1D4ED8;color:#fff;border-radius:999px;width:30px;height:30px;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 4px rgba(29,78,216,.2);font-size:14px;">▣</div>`,
  alert: (tone) =>
    `<div style="background:${
      tone === 'critical' || tone === 'high' ? '#DC2626' : '#D97706'
    };color:#fff;border-radius:999px;width:22px;height:22px;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 4px rgba(220,38,38,.15);font-size:11px;font-weight:700;">!</div>`,
  site: `<div style="background:#0E9F6E;color:#fff;border-radius:6px;width:20px;height:20px;display:flex;align-items:center;justify-content:center;font-size:10px;">•</div>`,
}

function divIcon(html, size = 30) {
  return L.divIcon({ html, className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] })
}

export default function LiveMap({
  corridor = [],
  position = null,
  markers = [],
  sites = [],
  height = 360,
  zoom = 8,
  center,
  interactive = true,
}) {
  const ref = useRef(null)
  const mapRef = useRef(null)
  const layerRef = useRef(null)

  useEffect(() => {
    if (!ref.current || mapRef.current) return
    const start = position || (corridor.length ? { lat: corridor[0][0], lng: corridor[0][1] } : center) || {
      lat: 13.0,
      lng: 78.9,
    }
    const map = L.map(ref.current, {
      center: [start.lat, start.lng],
      zoom,
      zoomControl: interactive,
      dragging: interactive,
      scrollWheelZoom: false,
      attributionControl: true,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map)
    layerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()

    if (corridor.length > 1) {
      const line = L.polyline(
        corridor.map((p) => [p[0], p[1]]),
        { color: '#1D4ED8', weight: 4, opacity: 0.75, lineJoin: 'round' },
      ).addTo(layer)
      L.polyline(
        corridor.map((p) => [p[0], p[1]]),
        { color: '#93B4FD', weight: 9, opacity: 0.22 },
      ).addTo(layer)
      if (corridor.length > 1) {
        L.marker([corridor[0][0], corridor[0][1]], { icon: divIcon(ICONS.site, 20) })
          .addTo(layer)
          .bindPopup('Origin')
        L.marker([corridor.at(-1)[0], corridor.at(-1)[1]], { icon: divIcon(ICONS.site, 20) })
          .addTo(layer)
          .bindPopup('Destination')
      }
      if (!center) map.fitBounds(line.getBounds(), { padding: [28, 28] })
    }

    sites.forEach((s) => {
      L.circleMarker([s.lat, s.lng], {
        radius: 5,
        color: '#1F4470',
        weight: 1,
        fillColor: '#0E9F6E',
        fillOpacity: 0.85,
      })
        .addTo(layer)
        .bindPopup(`<b>${s.name}</b><br/>${s.type || ''} ${s.distance_km ? `· ${s.distance_km} km` : ''}`)
    })

    markers.forEach((m) => {
      if (m.lat == null) return
      L.marker([m.lat, m.lng], { icon: divIcon(ICONS.alert(m.severity), 22) })
        .addTo(layer)
        .bindPopup(`<b>${m.title || m.category}</b><br/>${m.message || ''}`)
    })

    if (position) {
      const marker = L.marker([position.lat, position.lng], { icon: divIcon(ICONS.truck, 30) })
        .addTo(layer)
        .bindPopup('<b>Truck</b><br/>Live GPS (simulated)')
      if (center) map.setView([position.lat, position.lng], map.getZoom())
      marker
    }
  }, [corridor, position, markers, sites, center])

  return (
    <div
      ref={ref}
      style={{ height }}
      className="overflow-hidden rounded-xl border border-navy-900/10"
      role="img"
      aria-label="Route map"
    />
  )
}
