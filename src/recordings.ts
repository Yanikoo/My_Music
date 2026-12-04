/// <reference types="vite/client" />

export const recordings = import.meta.glob<string>('/local-audio/{pod-kolpakom,pod-kolpakom-jazz,stanu,dver-live,memuary}.mp3', {
  eager: true,
  query: '?url',
  import: 'default',
})
