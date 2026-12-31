import { useEffect, useRef } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router'
import { useSession } from '../session/SessionContext'

declare global {
  interface Window {
    /** Called by the Android app's Back button (MainActivity.java). True = handled here; false = close the app. */
    deskduskBack?: () => boolean
  }
}

/** Whatever lies on top of the page (the side menu, a sheet), the last one opened at the end. */
const layers: { close: () => void }[] = []

/** Android's Back button closes this layer before it leaves the page. */
export function useBackCloses(open: boolean, onClose: () => void) {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => {
    if (!open) return
    const layer = { close: () => latest.current() }
    layers.push(layer)
    return () => {
      layers.splice(layers.indexOf(layer), 1)
    }
  }, [open])
}

/** A second press this soon, before the page has changed, belongs to the same step back. */
const SAME_PRESS_MS = 400

/**
 * Android's Back button: close what is open, else the previous page; on Home and before login, close the app.
 * It keeps its own list of the pages visited, which starts again when the account or role changes: the browser
 * history still holds the pages of the person who logged out, and Back must never reach those.
 */
export function AndroidBack() {
  const { me, active } = useSession()
  const location = useLocation()
  const how = useNavigationType()
  const navigate = useNavigate()
  const who = me ? `${me.user.id} ${active?.key ?? ''}` : ''
  const home = active?.dashboardRoute
  const visited = useRef<{ who: string; keys: string[] }>({ who, keys: [] })
  const pressed = useRef(0)

  useEffect(() => {
    pressed.current = 0
    const { key } = location
    const v = visited.current
    const at = v.keys.indexOf(key)
    if (v.who !== who) visited.current = { who, keys: [key] }
    else if (at >= 0) v.keys = v.keys.slice(0, at + 1)
    else if (how === 'PUSH') v.keys = [...v.keys, key]
    else if (how === 'REPLACE') v.keys = [...v.keys.slice(0, -1), key]
    else v.keys = [key] // a page from before this list began
  }, [location, how, who])

  useEffect(() => {
    window.deskduskBack = () => {
      const top = layers.at(-1)
      if (top) {
        top.close()
        return true
      }
      if (!home || location.pathname === home || !location.pathname.startsWith(home.replace(/home$/, ''))) return false
      if (Date.now() - pressed.current < SAME_PRESS_MS) return true
      pressed.current = Date.now()
      if (visited.current.keys.length > 1) navigate(-1)
      else navigate(home, { replace: true })
      return true
    }
    return () => {
      delete window.deskduskBack
    }
  }, [home, location.pathname, navigate])

  return null
}
