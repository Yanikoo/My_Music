import { albumTitle, albumTracks } from './albumTracks'
import { underTheDome, underTheDomeJazz, underTheDomeWav } from './underTheDome'

export type Track = {
  id: string
  title: string
  artist: string
  lyrics: string
  audioOnly?: boolean
  missing?: boolean
  album?: string
  durationLabel?: string
  credit?: string
  draft?: boolean
  strumming?: string
  notes: Record<string, string>
}

export type TrackFolder = {
  title: string
  tracks: Track[]
}

export const firstVersion: Track = {
  id: 'first-version',
  title: 'Под колпаком · Первая версия',
  artist: 'NikroFil',
  lyrics: '',
  notes: {},
}

function audioTrack(id: string, title: string, durationLabel: string, artist = ''): Track {
  return { id, title, durationLabel, artist, lyrics: '', notes: {}, audioOnly: true }
}

export const publicFolders: TrackFolder[] = [
  { title: 'Альбом «' + albumTitle + '»', tracks: albumTracks },
  { title: 'Версии «Под колпаком»', tracks: [firstVersion, underTheDomeJazz, underTheDomeWav] },
  {
    title: 'Электронная музыка',
    tracks: [
      audioTrack('penumbra', 'PENUMBRA', '3:27', 'REZAX'),
      audioTrack('kosmos-fyuche', 'КОСМОС ФЬЮЧЕ', '2:56'),
    ],
  },
  { title: 'Биты', tracks: [audioTrack('vazhno-beat', 'Важно · Бит', '3:02', 'NиkroFil')] },
  {
    title: 'Мелодии',
    tracks: [
      audioTrack('yaponskaya', 'Японская', '3:31'),
      audioTrack('akkordeon', 'аккордеон', '4:48'),
    ],
  },
  {
    title: 'Треки',
    tracks: [
      { id: 'struny-v-temnote', title: 'Струны в темноте', artist: '', credit: 'Авторские стихи и бит', lyrics: '', notes: {} },
      audioTrack('anzorchik', 'я ебал твою телку, Анзорчик', '3:07'),
    ],
  },
]

export const publicTracks = publicFolders.flatMap(folder => folder.tracks)
export const defaultTrack: Track = { ...underTheDome, title: albumTitle, album: albumTitle }
