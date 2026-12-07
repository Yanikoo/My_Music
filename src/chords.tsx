import { useState } from 'react'
import type { Track } from './library'
import { albumCharts } from './albumChords'
import type { ChordChart } from './albumChords'

export type { ChordChart } from './albumChords'
const chordName = /^[A-G](?:#|b)?(?:m|maj|min|dim|aug|sus|add|M|\d)*(?:\/[A-G](?:#|b)?)?$/
const headings = /^(Куплет\b|Куплет\s|Припев|Партия облома|Проигрыш|Финал)/i
const markers = /\[([A-G][^\[\]\n]*)\]/g

function chordAt(chart: ChordChart, time: number) {
  let chord = ''
  for (const [start, name] of chart) {
    if (start > time) break
    chord = name
  }
  return chord
}

function readPattern(key: string) {
  try { return localStorage.getItem(key) || '' } catch { return '' }
}

export function useArrangement(track: Track, collectionChart?: ChordChart) {
  const storageKey = 'my-music:chords:' + track.id
  const [custom, setCustom] = useState(() => readPattern(storageKey))
  const dome = ['first-version', 'pod-kolpakom-2', 'pod-kolpakom-jazz'].includes(track.id)
  const door = track.id === 'dver-live'
  const pattern = custom || (door ? 'Am F C G' : dome ? 'Am C G D' : '')
  const chart = albumCharts[track.id] ?? collectionChart ?? []
  const progression = pattern.split(/\s+/).filter(Boolean)
  const lines = track.lyrics.split(/\r?\n/)
  let lineNumber = 0
  const lyrics = lines.map((line, index) => {
    if (!line.trim() || headings.test(line.trim())) return line
    const number = lineNumber++
    if (!custom && /\[[A-G][^\]]*\]/.test(line)) return line
    const plain = line.replace(markers, '')
    const timestamp = plain.match(/^(\d+):(\d{2})\s+/)
    const words = plain.slice(timestamp?.[0].length || 0).match(/\S+\s*/g) ?? []
    if (!words.length) return line
    if (progression.length) {
      const start = number * 2
      const midpoint = Math.ceil(words.length / 2)
      words[0] = '[' + progression[start % progression.length] + ']' + words[0]
      if (midpoint < words.length) words[midpoint] = '[' + progression[(start + 1) % progression.length] + ']' + words[midpoint]
    } else if (timestamp) {
      const start = Number(timestamp[1]) * 60 + Number(timestamp[2])
      const next = lines[index + 1]?.match(/^(\d+):(\d{2})/)
      const end = next ? Number(next[1]) * 60 + Number(next[2]) : start + 4
      let previous = ''
      words.forEach((word, i) => {
        const chord = chordAt(chart, start + (end - start) * i / words.length)
        if (chord && chord !== previous) words[i] = '[' + chord + ']' + word
        previous = chord
      })
    }
    return (timestamp?.[0] || '') + words.join('')
  }).join('\n')
  function save(value: string) {
    const names = value.trim().split(/[\s,–—-]+/).filter(Boolean)
    if (names.length > 32 || names.some(chord => !chordName.test(chord))) {
      throw new Error('Введи до 32 аккордов, например Am F C G.')
    }
    const normalized = names.join(' ')
    if (normalized) localStorage.setItem(storageKey, normalized)
    else localStorage.removeItem(storageKey)
    setCustom(normalized)
  }
  const hint = custom ? 'Твоя последовательность' : door ? 'Первый такт — два удара на Am, остальные на F. Второй — два на C, остальные на G.' :
    dome ? 'Бой «шестёрка» · ↓ ↓ ↑ ↑ ↓ ↑' : chart.length ? 'Подбор по записи · приблизительно' : ''
  return { lyrics, progression, chart: pattern ? [] : chart, hint, custom, save }
}

type Arrangement = ReturnType<typeof useArrangement>

export function ChordTools({ arrangement, seek }: { arrangement: Arrangement; seek: (time: number) => void }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  return <div className="chordTools">
    {arrangement.hint && <p>{arrangement.hint}</p>}
    {!!arrangement.progression.length && <div className="chordList">{arrangement.progression.map((name, i) => <b key={i}>{name}</b>)}</div>}
    {!!arrangement.chart.length && <details><summary>Аккорды по времени</summary><div className="chordTimes">
      {arrangement.chart.map(([s, name]) => <button key={s} type="button" onClick={() => seek(s)}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')} <b>{name}</b></button>)}
    </div></details>}
    {editing ? <form onSubmit={e => {
      e.preventDefault()
      try { arrangement.save(value); setEditing(false); setError('') }
      catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось сохранить') }
    }}>
      <label>Твоя последовательность на этом устройстве<input autoFocus value={value} maxLength={160} placeholder="Am F C G" onChange={e => setValue(e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="editActions"><button className="primary">Сохранить</button><button type="button" className="quiet" onClick={() => setEditing(false)}>Отмена</button>
      {arrangement.custom && <button type="button" className="quiet" onClick={() => { arrangement.save(''); setEditing(false) }}>Сбросить</button>}</div>
    </form> : <button className="quiet" onClick={() => { setValue(arrangement.custom || arrangement.progression.join(' ')); setError(''); setEditing(true) }}>Свои аккорды</button>}
  </div>
}
