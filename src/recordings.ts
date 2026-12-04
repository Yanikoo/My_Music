/// <reference types="vite/client" />

export const recordings = import.meta.glob<string>([
  '/local-audio/{pod-kolpakom,pod-kolpakom-jazz,stanu,dver-live,memuary,vazhno,hippi-turisty,vesenniy-led,struny-v-temnote,davay-vernemsya,put}.mp3',
  '/local-audio/pod-kolpakom-2.wav',
], {
  eager: true,
  query: '?url',
  import: 'default',
})
