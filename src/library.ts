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
      {
        "id": "my-rvay-2",
        "title": "МЫ рвай 2",
        "artist": "",
        "durationLabel": "3:11",
        "notes": {},
        "draft": true,
        "lyrics": "0:00  (неразборчиво)\n0:21  Разгорится огонь, я не твой, я чужой\n0:24  Стой, погоди, не смотри, что внутри\n0:26  Я несу только свет, его много вам не один\n0:29  Врядену кипасту, Стал один ради скукту, Прылый сук, в полном нашей мире они режут сук,\n0:36  На которым сидели и услышал в дуб, Матери за ревелие.\n0:43  Ради спрям воеду на огонь, Позорный скрой,\n0:45  Сколько ленту скрой оскрой, Оскрой лять ту боль, боль, сердце,\n0:49  Крой-крой не сможет победить, Здравый смысл, голодный аппетит.\n0:53  Ваших детей, естественно, оператив,\n0:56  Да беды не избежать увы, прости, ну и ты виноват, смотри, да ты посмотри.\n1:02  Тботное сердце, ну руки в крови, мы в рай они сдохнут, мы в рай они сдохнут, мы в рай они сдохнут, мы в рай.\n1:14  Не издохнут нахуй, кровавая плаха, не парень рубаха, тупой пошивый, как в фильме каха.\n1:20  Белая аптаха летит во небо,\n1:23  Держит их где моя королева.\n1:26  Стался один я чей-то сын,\n1:28  Своего не будет, я отвергаю размужение людей,\n1:32  Ложение род такова жизнь.\n1:35  Эй, малышка, за хуй мы подержись,\n1:38  Где мы клонируем убийцу,\n1:40  Тупое занятие боятся за жизнь,\n1:43  Да, спойный поступок совершил самоубийца,\n1:45  Его не понять простые тупицы,\n1:48  Лучше, что ты сделала до своего ребёнка, Это не разжать его, брусердро котёнка.\n1:54  Если всё закончится, то есть ли смысл Разогнала тоскопа весь под крышей.\n2:00  Мы в рай они сдохнут, Мы в рай они сдохнут, Мы в рай они сдохнут, Мы в рай они сдохнут, Мы в рай они сдохнут, Мы в рай они просто сдохнут.\n2:18  Вот же хохма, мозги плавятся как сыр, хохлан\n2:22  Синий экран рекламируют мордор\n2:29  Вот же хохма, мозги плавятся как сыр, хохлан\n2:33  Синий экран рекламируют мордор\n2:36  Осьги воряги весь мир перетянем зацепимся и пями\n2:40  И встретимся в яме, ями, ями, аю\n2:42  Очень густо нужно есть так, чтобы стало пусто\n2:46  Дин кусок поле горело я, тело не звело я, но негрустная звезда погаснет и станет тускла.\n2:54  Мэрай не сдохнут, мэрай не сдохнут."
      },
    ],
  },
]

export const publicTracks = publicFolders.flatMap(folder => folder.tracks)
export const defaultTrack: Track = { ...underTheDome, title: albumTitle, album: albumTitle }
