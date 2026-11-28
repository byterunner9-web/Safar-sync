import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { getToken } from './api'

const LiveContext = createContext(null)

export function LiveProvider({ children }) {
  const [status, setStatus] = useState('idle')
  const [alerts, setAlerts] = useState([])
  const [events, setEvents] = useState([])
  const [lastMessage, setLastMessage] = useState(null)
  const wsRef = useRef(null)
  const retryRef = useRef(null)
  const shouldRun = useRef(false)

  const connect = useCallback(() => {
    const token = getToken()
    if (!token) return
    shouldRun.current = true

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${proto}://${window.location.host}/ws?token=${token}`)
    wsRef.current = ws
    setStatus('connecting')

    ws.onopen = () => setStatus('live')
    ws.onmessage = (raw) => {
      let msg
      try {
        msg = JSON.parse(raw.data)
      } catch {
        return
      }
      setLastMessage(msg)
      if (msg.type === 'alert') {
        setAlerts((prev) => [msg.alert, ...prev].slice(0, 40))
      }
      setEvents((prev) => [{ ...msg, _ts: Date.now() }, ...prev].slice(0, 80))
    }
    ws.onclose = () => {
      setStatus('offline')
      if (shouldRun.current) {
        retryRef.current = setTimeout(connect, 3000)
      }
    }
    ws.onerror = () => ws.close()
  }, [])

  useEffect(() => {
    connect()
    return () => {
      shouldRun.current = false
      clearTimeout(retryRef.current)
      wsRef.current?.close()
    }
  }, [connect])

  const clearAlerts = useCallback(() => setAlerts([]), [])
  const value = useMemo(
    () => ({ status, alerts, events, lastMessage, clearAlerts }),
    [status, alerts, events, lastMessage, clearAlerts],
  )
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>
}

export const useLive = () => useContext(LiveContext)
