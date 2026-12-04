/// <reference types="vite/client" />

export const recordings = import.meta.glob<string>([
  '/local-audio/{pod-kolpakom,pod-kolpakom-jazz,stanu,dver-live,memuary,vazhno,vazhno-beat,hippi-turisty,vesenniy-led,struny-v-temnote,davay-vernemsya,put,pervyi-posle-boga,illyuziya}.mp3',
  '/local-audio/pod-kolpakom-2.wav',
], {
  eager: true,
  query: '?url',
  import: 'default',
})
