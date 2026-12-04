/// <reference types="vite/client" />

export const recordings = import.meta.glob<string>('/local-audio/{illyuziya,pervyi-posle-boga,put,davay-vernemsya,vesenniy-led,hippi-turisty,vazhno,memuary,stanu,dver-live,22,za-vetrami,abonent,zloy-hippi}.mp3', {
  eager: true,
  query: '?url',
  import: 'default',
})
