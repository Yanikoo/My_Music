import { recordings } from './recordings'
import { defaultTrack, firstVersion, publicFolders, publicTracks } from './library'
import type { Track, TrackFolder } from './library'
import { useArrangement, ChordTools } from './chords'
import type { ChordChart } from './chords'
import { InstallApp, OfflineTrack } from './pwa'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import './styles.css'

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options)
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new Error(typeof payload?.detail === 'string' ? payload.detail : 'Проверь поля и попробуй ещё раз')
  }
  return response.json()
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="dialogBody">
      <header><h2>{title}</h2><button type="button" className="close" aria-label="Закрыть" onClick={onClose}>×</button></header>
      {children}
    </section>
  </dialog>
}

function Lyrics({ track, chords, onNote }: { track: Track; chords: boolean; onNote: (phrase: string) => void }) {
  const phrases = Object.keys(track.notes).filter(Boolean).sort((a, b) => b.length - a.length)
  const pattern = phrases.length
    ? new RegExp('(' + phrases.map(phrase => phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g')
    : null

  return <div className="lyrics">{track.lyrics ? track.lyrics.split(/\r?\n/).map((line, index) =>
    <div className={chords && line.includes('[') ? 'lyricLine chordLine' : 'lyricLine'} key={index}>
      {line.split(/(\[(?!\?\])[^\[\]\n]+\])/g).map((part, partIndex) => partIndex % 2
        ? chords && <span className="chord" key={partIndex}>{part.slice(1, -1)}</span>
        : <span key={partIndex}>{(pattern ? part.split(pattern) : [part]).map((text, textIndex) =>
          Object.hasOwn(track.notes, text)
            ? <button key={textIndex} className="annotation" type="button" onClick={() => onNote(text)}>{text}</button>
            : text)}</span>)}
    </div>) : <p className="muted">К этому треку пока нет текста.</p>}</div>
}

function SongSheet({ track, chart, seek, onNote }: { track: Track; chart?: ChordChart; seek: (time: number) => void; onNote: (phrase: string) => void }) {
  const [show, setShow] = useState(false)
  const arrangement = useArrangement(track, chart)
  return <section className="song">
    <header><h2>{track.draft ? 'Черновик расшифровки' : track.lyrics ? 'Текст песни' : 'Аккорды'}</h2>
      <button className="chordSwitch" type="button" aria-pressed={show} aria-label={show ? 'Скрыть аккорды' : 'Показать аккорды'} onClick={() => setShow(!show)}>
        <span aria-hidden="true">♫</span> Аккорды
      </button></header>
    {show && <ChordTools arrangement={arrangement} seek={seek} />}
    {track.lyrics && <Lyrics track={show ? { ...track, lyrics: arrangement.lyrics } : track} chords={show} onNote={onNote} />}
  </section>
}

type AccessState = {
  premium: boolean
  collection: boolean
  lyrics: Record<string, string>
  videos: Record<string, string>
  charts?: Record<string, ChordChart>
}

const publicRelease = import.meta.env.MODE === 'public-library'
const lockedAccess: AccessState = { premium: false, collection: false, lyrics: {}, videos: {} }

function App() {
  const [access, setAccess] = useState(lockedAccess)
  const playerPanel = useRef<HTMLElement>(null)
  const [name, setName] = useState('')
  const [tracks, setTracks] = useState<Track[]>([])
  const [selected, setSelected] = useState(defaultTrack.id)
  const audio = useRef<HTMLAudioElement>(null)
  const [authorNotes, setAuthorNotes] = useState<Record<string, string>>({})
  useEffect(() => {
    const controller = new AbortController()
    setAuthorNotes({})
    if (name === 'Никита Фил') {
      void request<Record<string, string>>('/api/author-notes', { signal: controller.signal, cache: 'no-store' })
        .then(notes => { if (!controller.signal.aborted) setAuthorNotes(notes) })
        .catch(() => { if (!controller.signal.aborted) setError('Не удалось загрузить авторские заметки') })
    }
    return () => controller.abort()
  }, [name])
  const [note, setNote] = useState('')
  const [modal, setModal] = useState<'login' | 'upload' | 'access' | null>(null)
  const [error, setError] = useState('')
  const [loginName, setLoginName] = useState('')
  const [busy, setBusy] = useState(false)
  const folders: TrackFolder[] = tracks.length
    ? [{ title: 'Личные записи', tracks }, ...publicFolders]
    : publicFolders
  const track = tracks.find(item => item.id === selected)
    ?? publicTracks.find(item => item.id === selected)
    ?? defaultTrack
  const exclusive = track === firstVersion
  const personal = tracks.some(item => item.id === track.id)
  const scope = exclusive ? 'premium' : !personal && !track.album ? 'collection' : null
  const locked = scope !== null && !access[scope]
  const preview = exclusive && locked
  let audioUrl = recordings['/local-audio/' + track.id + '.mp3']
  if (personal) audioUrl = '/api/tracks/' + track.id + '/audio'
  if (exclusive) audioUrl = preview ? '/api/first-version/preview' : '/api/first-version/audio'
  if (preview && publicRelease) audioUrl = '/first-preview.wav'
  if (scope === 'collection') audioUrl = locked ? '' : '/api/collection/' + track.id + '/audio'

  const displayed = scope !== null ? { ...track, lyrics: access.lyrics[track.id] ?? track.lyrics } : track

  function choose(id: string) {
    setSelected(id)
    setError('')
    if (window.matchMedia('(max-width: 730px)').matches) {
      requestAnimationFrame(() => playerPanel.current?.scrollIntoView({ block: 'start' }))
    }
  }

  async function refreshAccess() {
    setAccess(await request<AccessState>('/api/access', { cache: 'no-store' }))
  }

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    void request<AccessState>('/api/access', { ...options, cache: 'no-store' })
      .then(setAccess)
      .catch(() => { if (navigator.onLine && !controller.signal.aborted) setError('Не удалось проверить доступ') })
    void fetch('/api/me', options).then(async response => {
      if (!response.ok) return
      const session: { name: string } = await response.json()
      const library = await request<Track[]>('/api/tracks', options)
      setName(session.name)
      setTracks(library)
      setSelected(library[0]?.id ?? defaultTrack.id)
    }).catch(() => { if (navigator.onLine && !controller.signal.aborted) setError('Не удалось загрузить библиотеку') })
    return () => controller.abort()
  }, [])

  function open(form: 'login' | 'upload' | 'access') {
    setError('')
    setModal(form)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      if (modal === 'access' && scope) {
        await request('/api/access/' + scope, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: data.get('code') }),
        })
        await refreshAccess()
      } else if (modal === 'login') {
        const account = await request<{ name: string }>('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: data.get('name'), code: data.get('code') ?? '' }),
        })
        const library = await request<Track[]>('/api/tracks')
        await refreshAccess()
        setName(account.name)
        setTracks(library)
        setSelected(exclusive ? firstVersion.id : (library[0]?.id ?? defaultTrack.id))
      } else {
        const uploaded = await request<Track>('/api/tracks', { method: 'POST', body: data })
        setTracks(previous => [uploaded, ...previous])
        setSelected(uploaded.id)
      }
      setModal(null)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Действие не удалось')
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    try {
      await request('/api/logout', { method: 'POST' })
      setAccess(lockedAccess)
      setName('')
      setTracks([])
      setSelected(defaultTrack.id)
      setError('')
    } catch {
      setError('Не удалось выйти. Попробуй ещё раз.')
    }
  }

  return <>
    <div className="top"><div className="topInner"><div className="brand"><span>♫</span> My Music</div>
      <div className="topActions"><InstallApp />{name ? <div className="account"><span>{name}</span><button className="quiet" onClick={logout}>Выйти</button></div>
        : <div className="account">{(access.collection || access.premium) && <button className="quiet" onClick={logout}>Закрыть доступ</button>}
          <button className="quiet" onClick={() => open('login')}>Войти</button></div>}</div>
    </div></div>
    <main className="layout">
      <aside>
        <h2>Библиотека</h2>
        {!publicRelease && <button className="primary add" onClick={() => open(name ? 'upload' : 'login')}>＋ Добавить трек</button>}
        <button type="button" className="track goldTrack featured" onClick={() => choose(firstVersion.id)}>
          <span className="trackIcon" aria-hidden="true">♪</span>
          <span><strong>Под колпаком</strong><small>Премиум · Первая версия</small></span>
        </button>
        <nav aria-label="Треки">
          {folders.map(folder => (
            <details className="trackFolder" key={folder.title}>
              <summary>
                <span className="folderIcon" aria-hidden="true" />
                <span>{folder.title}</span>
                <span className="folderCount" aria-hidden="true">{folder.tracks.length}</span>
              </summary>
              <div className="folderTracks" role="group" aria-label={folder.title}>
                {folder.tracks.map(item => (
                  <button type="button" key={item.id} disabled={item.missing}
                    className={item === firstVersion ? 'track goldTrack' : 'track'}
                    aria-current={track.id === item.id ? 'true' : undefined} onClick={() => choose(item.id)}>
                    <span className="trackIcon" aria-hidden="true">♪</span>
                    <span><strong>{item.title}</strong>
                      <small>{item.missing ? 'Нет записи' : item.artist || item.credit || item.durationLabel || 'Без исполнителя'}</small>
                    </span>
                  </button>
                ))}
              </div>
            </details>
          ))}
        </nav>
      </aside>
      <article ref={playerPanel} className={exclusive ? "exclusive" : undefined}>
        <div className="hero">
          <div className="cover" aria-hidden="true"><div className="record"><i /></div></div>
          <div className="trackInfo">{exclusive && <span className="goldLabel">Эксклюзив</span>}<h1>{track.title}</h1>{track.artist && <p>{track.artist}</p>}</div>
        </div>
        {preview && <p className="demoHint">Предпрослушивание · 5 секунд</p>}
        {track.album && <p className="demoHint">Альбом «{track.album}»</p>}
        {track.credit && <p className="demoHint">{track.credit}</p>}
        {!audioUrl
          ? locked ? null : <p className="demoHint">Аудиозаписи пока нет.</p>
          : <audio ref={audio} controls preload="metadata" src={audioUrl} aria-label={track.title}
            onError={() => { if (scope && !locked) void refreshAccess().catch(() => setError('Не удалось загрузить аудио')) }} />}
        {!locked && access.videos[track.id] && <p className="videoLink"><a href={access.videos[track.id]} target="_blank" rel="noopener noreferrer">Смотреть на YouTube ↗</a></p>}
        {track.album && audioUrl && <OfflineTrack key={audioUrl} url={audioUrl} />}
        {name === 'Никита Фил' && authorNotes[track.id] && <details className="authorNote"><summary>Моя история песни</summary><p>{authorNotes[track.id]}</p></details>}
        {locked ? <section className="song"><header><h2>Доступ к записи</h2></header>
          <div className="lockedSong"><div className="blurredLines" aria-hidden="true"><i /><i /><i /><i /></div>
          <button className="unlock" onClick={() => open('access')}>{exclusive ? 'Открыть премиум по коду' : 'Открыть коллекцию по коду'}</button></div>
        </section> : <SongSheet key={track.id} track={displayed} chart={access.charts?.[track.id]} onNote={setNote}
          seek={time => { if (audio.current) audio.current.currentTime = time }} />}
        {error && !modal && <p role="alert" className="error">{error}</p>}
      </article>
    </main>
    {note && <Modal title={note} onClose={() => setNote('')}><p className="noteBody">{track.notes[note]}</p></Modal>}
    {modal && <Modal title={modal === 'access' ? (exclusive ? 'Код премиум-трека' : 'Код коллекции') : modal === 'login' ? 'Вход в библиотеку' : 'Новый трек'} onClose={() => { if (!busy) setModal(null) }}>
      <form onSubmit={submit}>
        {modal === 'access' ? <label>Код доступа<input name="code" type="password" inputMode="numeric" required maxLength={128} autoComplete="off" /></label>
          : modal === 'login' ? <><label>Имя<input name="name" required maxLength={60} autoComplete="username" value={loginName} onChange={event => setLoginName(event.target.value)} /></label>
          {["никита", "никита фил"].includes(loginName.trim().toLowerCase()) && <label>Личный код<input name="code" type="password" required maxLength={128} autoComplete="current-password" /></label>}</> : <>
          <label>Название<input name="title" required maxLength={180} /></label>
          <label>Исполнитель<input name="artist" maxLength={180} /></label>
          <label>Аудио до 80 МБ<input name="audio" type="file" accept=".mp3,.wav,.ogg,.m4a,.flac,.webm" required /></label>
          <label>Текст и аккорды<textarea name="lyrics" rows={5} maxLength={80000} placeholder="[Am]Первая строка песни" /></label>
          <label>Аннотации<textarea name="notes" rows={3} maxLength={40000} placeholder="Фраза из песни | Пояснение" /></label>
        </>}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Подожди…' : modal === 'access' ? 'Открыть' : modal === 'login' ? 'Войти' : 'Сохранить трек'}</button>
      </form>
    </Modal>}
  </>
}

createRoot(document.getElementById('root')!).render(<App />)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const build = new URL(import.meta.url).pathname.split('/').pop()
  void navigator.serviceWorker.register('/sw.js?v=' + encodeURIComponent(build || 'local')).catch(() => {})
}
