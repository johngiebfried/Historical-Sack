/** A button that puts the console on the whole screen, for the projector, and back. F does the same. */
import { useEffect, useState } from 'react'

const supported = () => typeof document !== 'undefined' && Boolean(document.fullscreenEnabled)

export default function FullScreen() {
  const [on, setOn] = useState(() => typeof document !== 'undefined' && Boolean(document.fullscreenElement))
  useEffect(() => {
    const change = () => setOn(Boolean(document.fullscreenElement))
    const onKey = (e) => {
      if (e.key.toLowerCase() !== 'f' || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select')) return
      e.preventDefault()
      toggle()
    }
    document.addEventListener('fullscreenchange', change)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('fullscreenchange', change); window.removeEventListener('keydown', onKey) }
  }, [])
  if (!supported()) return null
  return (
    <button type="button" className="fullscreen-button" onClick={toggle} aria-keyshortcuts="f" aria-pressed={on}>
      {on ? 'Leave full screen' : 'Full screen'}
    </button>
  )
}

function toggle() {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
  else document.documentElement.requestFullscreen?.().catch(() => {})
}
