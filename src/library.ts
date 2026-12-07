import { albumTitle, albumTracks, titleTrack } from './albumTracks'
import { underTheDomeJazz, underTheDomeWav } from './underTheDome'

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
  collectionAudio?: boolean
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
  title: 'Под колпаком',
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
    title: 'Мелодии',
    tracks: [
      audioTrack('kosmos-fyuche', 'КОСМОС ФЬЮЧЕ', '2:56'),
      audioTrack('vazhno-beat', 'Важно · Бит', '3:02', 'NиkroFil'),
      audioTrack('yaponskaya', 'Японская', '3:31'),
      audioTrack('akkordeon', 'аккордеон', '4:48'),
    ],
  },

]

export const publicTracks = publicFolders.flatMap(folder => folder.tracks)
export const defaultTrack: Track = titleTrack
