import { useEffect, useState } from 'react'

type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
const downloads = 'my-music-downloads-v1'

export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  const [help, setHelp] = useState(false)
  const [installed, setInstalled] = useState(matchMedia('(display-mode: standalone)').matches)
  useEffect(() => {
    function ready(e: Event) { e.preventDefault(); setPrompt(e as InstallPrompt) }
    function done() { setInstalled(true); setHelp(false) }
    window.addEventListener('beforeinstallprompt', ready)
    window.addEventListener('appinstalled', done)
    return () => { window.removeEventListener('beforeinstallprompt', ready); window.removeEventListener('appinstalled', done) }
  }, [])
  if (installed) return null
  return <div className="installApp"><button className="quiet" aria-expanded={help} onClick={async () => {
    if (prompt) { await prompt.prompt(); await prompt.userChoice; setPrompt(null) }
    else setHelp(!help)
  }}>Установить</button>{help && <div className="installHelp"><button className="close" aria-label="Закрыть подсказку" onClick={() => setHelp(false)}>×</button>
    На iPhone открой сайт в Safari и выбери «Поделиться» → «На экран Домой». На Android открой меню браузера и выбери «Установить приложение».</div>}</div>
}

export function OfflineTrack({ url }: { url: string }) {
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    if ('caches' in window) void caches.open(downloads).then(c => c.match(url)).then(r => { if (current) setSaved(!!r) }).catch(() => {})
    return () => { current = false }
  }, [url])
  if (!('serviceWorker' in navigator) || !('caches' in window)) return null
  async function toggle() {
    setBusy(true); setError('')
    try {
      const cache = await caches.open(downloads)
      if (saved) await cache.delete(url)
      else {
        const response = await fetch(url, { cache: 'reload' })
        if (response.status !== 200 || !response.headers.get('Content-Type')?.startsWith('audio/')) throw new Error()
        await cache.put(url, response)
      }
      setSaved(!saved)
    } catch { setError('Не удалось сохранить изменение. Проверь сеть и свободное место.') }
    finally { setBusy(false) }
  }
  return <div className="offlineAction"><button className="quiet" aria-pressed={saved} disabled={busy} onClick={toggle}>
    {busy ? 'Подожди…' : saved ? 'Убрать из офлайна' : 'Сохранить офлайн'}</button>{error && <p role="alert">{error}</p>}</div>
}
