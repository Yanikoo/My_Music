import { recordings } from './recordings'
import { defaultTrack, firstVersion, publicFolders, publicTracks } from './library'
import type { Track, TrackFolder } from './library'
import { useArrangement, ChordTools } from './chords'
import type { ChordChart } from './chords'
import { InstallApp, OfflineTrack } from './pwa'
import { AnimatedBackground, Mascot } from './visuals'
import { LyricsEditor, RichLyrics } from './LyricsEditor'
import type { JSONContent } from '@tiptap/react'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import '@fontsource-variable/manrope'
import './styles.css'

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options)
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new Error(typeof payload?.detail === 'string' ? payload.detail : 'Проверь поля и попробуй ещё раз')
  }
  return response.json()
}

function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className={wide ? 'loginDialog' : undefined} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="dialogBody">
      {wide ? <div className="authHeading"><span className="authNote" aria-hidden="true">♫</span><h2>{title}</h2>{title !== 'Регистрация' && <p>Войди, чтобы получить доступ к своей музыке</p>}<button type="button" className="close" aria-label="Закрыть" onClick={onClose}>×</button></div>
        : <header><h2>{title}</h2><button type="button" className="close" aria-label="Закрыть" onClick={onClose}>×</button></header>}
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

function SongSheet({ track, chart, seek, onNote, canEdit }: { track: Track; chart?: ChordChart; seek: (time: number) => void; onNote: (phrase: string) => void; canEdit: boolean }) {
  const [show, setShow] = useState(false)
  const [showText, setShowText] = useState(true)
  const storageKey = 'my-music:lyrics:' + track.id
  const [savedLyrics, setSavedLyrics] = useState<string | null>(() => {
    try { return canEdit ? localStorage.getItem(storageKey) : null } catch { return null }
  })
  const [editing, setEditing] = useState(false)
  const richKey = storageKey + ':format'
  const [rich, setRich] = useState<JSONContent | null>(() => {
    try { const value = canEdit ? localStorage.getItem(richKey) : null; return value ? JSON.parse(value) : null } catch { return null }
  })
  const [editError, setEditError] = useState('')
  const effectiveTrack = { ...track, lyrics: savedLyrics ?? track.lyrics }
  const arrangement = useArrangement(effectiveTrack, chart)
  return <section className="song">
    <header><h2>{track.draft ? 'Черновик расшифровки' : effectiveTrack.lyrics ? 'Текст песни' : 'Аккорды'}</h2>
      <div className="songControls">
        <button className="chordSwitch" type="button" aria-pressed={showText} aria-label={showText ? 'Скрыть текст' : 'Показать текст'} onClick={() => { if (showText) setShow(false); setShowText(!showText) }}>
          <span aria-hidden="true">☰</span> Текст
        </button>
        <button className="chordSwitch" type="button" aria-pressed={show} aria-label={show ? 'Скрыть аккорды' : 'Показать аккорды'} onClick={() => { if (!show) setShowText(true); setShow(!show) }}>
          <span aria-hidden="true">♫</span> Аккорды
        </button>
      </div></header>
    {show && <ChordTools arrangement={arrangement} seek={seek} />}
    {showText && (editing ? <LyricsEditor text={effectiveTrack.lyrics} rich={rich} onCancel={() => setEditing(false)}
      onSave={(text, format) => {
        try {
          localStorage.setItem(storageKey, text)
          localStorage.setItem(richKey, JSON.stringify(format))
          setSavedLyrics(text)
          setRich(format)
          setEditing(false)
          setEditError('')
        } catch { setEditError('Не удалось сохранить текст на устройстве.') }
      }}
      onReset={savedLyrics !== null ? () => {
        try {
          localStorage.removeItem(storageKey)
          localStorage.removeItem(richKey)
          setSavedLyrics(null)
          setRich(null)
          setEditing(false)
          setEditError('')
        } catch { setEditError('Не удалось сбросить текст на устройстве.') }
      } : undefined} /> : <>
      {effectiveTrack.lyrics && (rich && !show ? <RichLyrics content={rich} /> : <Lyrics track={show ? { ...effectiveTrack, lyrics: arrangement.lyrics } : effectiveTrack} chords={show} onNote={onNote} />)}
      {canEdit && <button className="quiet editLyrics" type="button" onClick={() => { setEditError(''); setEditing(true) }}>Редактировать текст</button>}
    </>)}
    {editError && <p role="alert" className="error">{editError}</p>}
  </section>
}

type AccessState = {
  premium: boolean
  collection: boolean
  lyrics: Record<string, string>
  videos: Record<string, string>
  friend?: boolean
  charts?: Record<string, ChordChart>
}

const publicRelease = import.meta.env.MODE === 'public-library'
const lockedAccess: AccessState = { premium: false, collection: false, lyrics: {}, videos: {} }

function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return localStorage.getItem('my-music:theme') === 'dark' ? 'dark' : 'light' } catch { return 'light' }
  })
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('my-music:theme', theme) } catch { /* Theme still works for this session. */ }
  }, [theme])
  const [access, setAccess] = useState(lockedAccess)
  const playerPanel = useRef<HTMLElement>(null)
  const [name, setName] = useState('')
  const [sessionReady, setSessionReady] = useState(false)
  const [sessionError, setSessionError] = useState(false)
  const [tracks, setTracks] = useState<Track[]>([])
  const [likes, setLikes] = useState<{ liked: boolean; count: number; people: { name: string; email: string }[] } | null>(null)
  const [likesOpen, setLikesOpen] = useState(false)
  const [likeBusy, setLikeBusy] = useState(false)
  const [likesUnavailable, setLikesUnavailable] = useState(false)
  const [likeNotice, setLikeNotice] = useState(false)
  useEffect(() => {
    if (!likeNotice) return
    const timer = window.setTimeout(() => setLikeNotice(false), 3500)
    return () => window.clearTimeout(timer)
  }, [likeNotice])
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
  const [withoutEmail, setWithoutEmail] = useState(false)
  const [escapeCount, setEscapeCount] = useState(0)
  const [registering, setRegistering] = useState(false)
  const [passwordLogin, setPasswordLogin] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showCode, setShowCode] = useState(false)
  const [passwordFocused, setPasswordFocused] = useState(false)
  const [busy, setBusy] = useState(false)
  const folders: TrackFolder[] = tracks.length
    ? [{ title: 'Личные записи', tracks }, ...publicFolders]
    : publicFolders
  const track = tracks.find(item => item.id === selected)
    ?? publicTracks.find(item => item.id === selected)
    ?? defaultTrack
  useEffect(() => {
    const controller = new AbortController()
    setLikes(null)
    setLikesUnavailable(false)
    setLikesOpen(false)
    if (name) {
      void request<{ liked: boolean; count: number; people: { name: string; email: string }[] }>('/api/likes/' + encodeURIComponent(track.id), { signal: controller.signal })
        .then(setLikes).catch(() => { if (!controller.signal.aborted) setLikesUnavailable(true) })
    }
    return () => controller.abort()
  }, [name, track.id])

  async function toggleLike() {
    if (!name) { open('login'); return }
    if (likesUnavailable) { setLikeNotice(true); return }
    if (!likes || likeBusy) return
    setLikeBusy(true)
    try {
      const result = await request<typeof likes>('/api/likes/' + encodeURIComponent(track.id), {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ liked: !likes.liked }),
      })
      setLikes(result)
    } catch { setError('Не удалось сохранить лайк') }
    finally { setLikeBusy(false) }
  }

  const owner = name === 'Никита Фил'
  const hiddenIds = owner ? [] : ['anzorchik', 'penumbra']
  const exclusive = track === firstVersion
  const personal = tracks.some(item => item.id === track.id)
  const scope = exclusive ? 'premium' : track.collectionAudio || (!personal && !track.album) ? 'collection' : null
  const friendDome = !!access.friend && ['pod-kolpakom-jazz', 'pod-kolpakom-2'].includes(track.id)
  const locked = scope !== null && !access[scope] && !friendDome
  const preview = exclusive && locked
  let audioUrl = recordings['/local-audio/' + track.id + '.mp3']
  if (personal) audioUrl = '/api/tracks/' + track.id + '/audio'
  if (exclusive) audioUrl = preview ? '/api/first-version/preview' : '/api/first-version/audio'
  if (preview && publicRelease) audioUrl = '/first-preview.wav'
  if (scope === 'collection') audioUrl = locked ? '' : '/api/collection/' + track.id + '/audio'

  useEffect(() => {
    const player = audio.current
    if (!player) return
    player.pause()
    player.load()
    return () => { player.pause() }
  }, [audioUrl])

  const displayed = scope !== null ? { ...track, lyrics: access.lyrics[track.id] ?? track.lyrics } : track

  function choose(id: string) {
    if (!owner && ['anzorchik', 'penumbra'].includes(id)) return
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
      if (response.status === 401) {
        if (!controller.signal.aborted) {
          history.replaceState(null, '', '/login')
          setModal('login')
          setSessionReady(true)
        }
        return
      }
      if (!response.ok) throw new Error('session')
      const session: { name: string } = await response.json()
      const library = await request<Track[]>('/api/tracks', options)
      if (controller.signal.aborted) return
      setName(session.name)
      setTracks(library)
      setSelected(library[0]?.id ?? defaultTrack.id)
      history.replaceState(null, '', '/')
      setSessionReady(true)
    }).catch(() => {
      if (!controller.signal.aborted) {
        setSessionError(true)
        setSessionReady(true)
      }
    })
    return () => controller.abort()
  }, [])

  function open(form: 'login' | 'upload' | 'access') {
    setError('')
    if (form === 'login') { setRegistering(false); setPasswordLogin(false); setEscapeCount(0); setWithoutEmail(false); setShowPassword(false); setShowCode(false); setPasswordFocused(false) }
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
        const credentials = { name: data.get('name'), code: data.get('code') ?? '', email: !registering && !passwordLogin && withoutEmail ? '' : data.get('email') ?? '', password: data.get('password') ?? '' }
        if (registering) await request('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) })
        const account = await request<{ name: string }>('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(credentials),
        })
        const library = await request<Track[]>('/api/tracks')
        await refreshAccess()
        setName(account.name)
        history.replaceState(null, '', '/')
        setTracks(library)
        setSelected(exclusive ? firstVersion.id : (library[0]?.id ?? defaultTrack.id))
      } else {
        const uploaded = await request<Track>('/api/tracks', { method: 'POST', body: data })
        setTracks(previous => [uploaded, ...previous])
        setSelected(uploaded.id)
      }
      setModal(null)
    } catch (failure) {
      if (modal === 'login' && !registering && failure instanceof Error && failure.message === 'Для этого аккаунта введи пароль') {
        setPasswordLogin(true)
      }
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
      history.replaceState(null, '', '/login')
      setRegistering(false)
      setPasswordLogin(false)
      setWithoutEmail(false)
      setModal('login')
      setTracks([])
      setSelected(defaultTrack.id)
      setError('')
    } catch {
      setError('Не удалось выйти. Попробуй ещё раз.')
    }
  }

  return <>
    <AnimatedBackground theme={theme} />
    {sessionReady && <><div className={name ? undefined : 'libraryPreview'} inert={!name}><div className="top"><div className="topInner"><div className="brand"><span>♫</span> My Music</div>
      <div className="headerRight">
        <div className="topActions"><button className="quiet themeButton" type="button" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} aria-label={theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему'}>{theme === 'light' ? '☾' : '☀'}</button><InstallApp /></div>
        {name ? <div className="profileGroup"><div className="profileInfo" aria-label={'Профиль ' + name}>
          <span className="profileAvatar" aria-hidden="true">{Array.from(name.trim())[0]?.toLocaleUpperCase()}</span>
          <span className="profileName" title={name}>{name}</span>
        </div><button className="quiet logoutButton" onClick={logout}>Выйти</button></div>
          : <div className="account"><button className="quiet" onClick={() => open('login')}>Войти</button><button className="quiet" onClick={() => { open('login'); setRegistering(true) }}>Регистрация</button></div>}
      </div>
    </div></div>
    <main className="layout">
      <aside>
        <h2>Библиотека</h2>
        {!publicRelease && <button className="primary add" onClick={() => open(name ? 'upload' : 'login')}>＋ Добавить трек</button>}
        <nav aria-label="Треки">
          {folders.map(folder => (
            <details className="trackFolder" key={folder.title} open={!name && folder.title.startsWith('Альбом') ? true : undefined}>
              <summary>
                <span className="folderIcon" aria-hidden="true" />
                <span>{folder.title}</span>
                <span className="folderCount" aria-label={folder.tracks.filter(item => !hiddenIds.includes(item.id)).length + ' из ' + folder.tracks.length + ' доступно'}>{folder.tracks.filter(item => !hiddenIds.includes(item.id)).length} / {folder.tracks.length}</span>
              </summary>
              <div className="folderTracks" role="group" aria-label={folder.title}>
                {folder.tracks.map(item => (
                  <button type="button" key={item.id} disabled={item.missing || hiddenIds.includes(item.id)}
                    className={item === firstVersion ? 'track goldTrack' : 'track'}
                    aria-current={track.id === item.id ? 'true' : undefined} onClick={() => choose(item.id)}>
                    <span className="trackIcon" aria-hidden="true">♪</span>
                    <span><strong>{hiddenIds.includes(item.id) ? 'Недоступно' : item.title}</strong>
                      <small>{hiddenIds.includes(item.id) ? 'Закрытая запись' : item.missing ? 'Нет записи' : item.artist || item.credit || item.durationLabel || 'Без исполнителя'}</small>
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
        {!audioUrl && !locked && <p className="demoHint">Аудиозаписи пока нет.</p>}
        {!locked && access.videos[track.id] && <p className="videoLink"><a href={access.videos[track.id]} target="_blank" rel="noopener noreferrer">Смотреть на YouTube ↗</a></p>}
        {track.album && audioUrl && <OfflineTrack key={audioUrl} url={audioUrl} />}
        {name === 'Никита Фил' && authorNotes[track.id] && <details className="authorNote"><summary>Моя история песни</summary><p>{authorNotes[track.id]}</p></details>}
        {locked ? <section className="song"><header><h2>Доступ к записи</h2></header>
          <div className="lockedSong"><div className="blurredLines" aria-hidden="true"><i /><i /><i /><i /></div>
          <button className="unlock" onClick={() => open('access')}>{exclusive ? 'Открыть премиум по коду' : 'Открыть коллекцию по коду'}</button></div>
        </section> : <SongSheet key={track.id + name} canEdit={owner} track={displayed} chart={access.charts?.[track.id]} onNote={setNote}
          seek={time => { if (audio.current) audio.current.currentTime = time }} />}
        {error && !modal && <p role="alert" className="error">{error}</p>}
      </article>
    </main>
    {name && <div className="bottomPlayer">
      <div className="bottomTrack"><span className="bottomIcon" aria-hidden="true">♪</span><span><strong>{track.title}</strong><small>{track.artist || track.credit || 'My Music'}</small></span></div>
      <div className="bottomAudio">{audioUrl ? <audio ref={audio} controls preload="metadata" src={audioUrl} aria-label={track.title}
        onError={() => { if (scope && !locked) void refreshAccess().catch(() => setError('Не удалось загрузить аудио')) }} /> : <span>{locked ? 'Открой запись по коду' : 'Нет записи'}</span>}</div>
      <div className="bottomLikes"><button type="button" className="likeButton" aria-label={likes?.liked ? 'Убрать лайк' : 'Поставить лайк'} aria-pressed={likes?.liked || false} onClick={toggleLike} disabled={likeBusy || (!!name && likes === null && !likesUnavailable)}>♥</button>
        {likes && <span>{likes.count}</span>}
        {name === 'Никита Фил' && !!likes?.count && <button type="button" className="quiet likePeople" onClick={() => setLikesOpen(true)}>Кто оценил</button>}
      </div>
    </div>}
    </div></>}
    {!sessionReady && <p className="sessionMessage">Загрузка…</p>}
    {sessionError && <div className="sessionMessage" role="alert">Не удалось подключиться к библиотеке. Проверь соединение и обнови страницу.</div>}
    {likeNotice && <div className="likeToast" role="status">Лайки будут сохраняться в следующей версии.</div>}
    {likesOpen && likes && <Modal title="Кто оценил" onClose={() => setLikesOpen(false)}><ul className="likesList">{likes.people.map((person, index) => <li key={index}>{person.name}{person.email && <> · {person.email}</>}</li>)}</ul></Modal>}
    {note && <Modal title={note} onClose={() => setNote('')}><p className="noteBody">{track.notes[note]}</p></Modal>}
    {modal && <Modal wide={modal === 'login'} title={modal === 'access' ? (exclusive ? 'Код премиум-трека' : 'Код коллекции') : modal === 'login' ? (registering ? 'Регистрация' : 'Вход в библиотеку') : 'Новый трек'} onClose={() => { if (!busy && (modal !== 'login' || name)) setModal(null) }}>
      <div className={modal === 'login' && registering ? 'registerLayout' : undefined}>
      {modal === 'login' && registering && <Mascot side="left" shy={passwordFocused} />}
      <form onSubmit={submit}>
        {modal === 'access' ? <label>Код доступа<input name="code" type="password" inputMode="numeric" required maxLength={128} autoComplete="off" /></label>
          : modal === 'login' ? <><label>Имя<input name="name" required maxLength={60} autoComplete="username" value={loginName} onChange={event => setLoginName(event.target.value)} /></label>
          {(registering || passwordLogin || !withoutEmail) && <label>Почта<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>}
          {(registering || passwordLogin) && <label>Пароль<span className="passwordField"><input aria-label="Пароль" name="password" type={showPassword ? 'text' : 'password'} required minLength={8} maxLength={128} autoComplete={registering ? 'new-password' : 'current-password'} onFocus={() => setPasswordFocused(true)} onBlur={() => setPasswordFocused(false)} /><button type="button" className="passwordVisibility" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}><span className={'eyeIcon' + (showPassword ? ' eyeVisible' : '')} aria-hidden="true"><i /></span></button></span></label>}
          {!registering && !passwordLogin && <div className="emailChoice">
            <label className={'emailToggle move' + escapeCount} onMouseEnter={() => { if (!withoutEmail) setEscapeCount(count => Math.min(count + 1, 5)) }}>
              <input type="checkbox" checked={withoutEmail} onChange={event => setWithoutEmail(event.target.checked)} /> Зайти без почты
            </label>
            {withoutEmail && <span className="celebration" aria-hidden="true"><i>✦</i><i>✧</i><i>✦</i><i>✧</i><i>✦</i><i>✧</i></span>}
          </div>}
          {!registering && withoutEmail && <p className="emailCaught" role="status">О, раз ты меня поймал 🙂, можешь зайти без почты. Но если захочешь зарегистрироваться, её придётся ввести.</p>}
          {!registering && <label>Личный код (необязательно)<span className="passwordField"><input aria-label="Личный код" name="code" type={showCode ? 'text' : 'password'} maxLength={128} autoComplete="current-password" onFocus={() => setPasswordFocused(true)} onBlur={() => setPasswordFocused(false)} /><button type="button" className="passwordVisibility" onClick={() => setShowCode(value => !value)} aria-label={showCode ? 'Скрыть личный код' : 'Показать личный код'}><span className={'eyeIcon' + (showCode ? ' eyeVisible' : '')} aria-hidden="true"><i /></span></button></span></label>}</> : <>
          <label>Название<input name="title" required maxLength={180} /></label>
          <label>Исполнитель<input name="artist" maxLength={180} /></label>
          <label>Аудио до 80 МБ<input name="audio" type="file" accept=".mp3,.wav,.ogg,.m4a,.flac,.webm" required /></label>
          <label>Текст и аккорды<textarea name="lyrics" rows={5} maxLength={80000} placeholder="[Am]Первая строка песни" /></label>
          <label>Аннотации<textarea name="notes" rows={3} maxLength={40000} placeholder="Фраза из песни | Пояснение" /></label>
        </>}
        {error && <p role="alert" className="error">{error}</p>}
        {modal === 'login' && <button type="button" className="quiet authMode" onClick={() => { setRegistering(!registering); setWithoutEmail(false); setEscapeCount(0); setPasswordLogin(false); setError('') }}>
          {registering ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Регистрация'}
        </button>}
        <button className="primary" disabled={busy}>{busy ? 'Подожди…' : modal === 'access' ? 'Открыть' : modal === 'login' ? (registering ? 'Зарегистрироваться' : 'Войти') : 'Сохранить трек'}</button>
      </form>
      {modal === 'login' && registering && <Mascot side="right" shy={passwordFocused} />}
      </div>
    </Modal>}
  </>
}

createRoot(document.getElementById('root')!).render(<App />)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const build = new URL(import.meta.url).pathname.split('/').pop()
  void navigator.serviceWorker.register('/sw.js?v=' + encodeURIComponent(build || 'local')).catch(() => {})
}
