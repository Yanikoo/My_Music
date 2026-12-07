import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import FOG from 'vanta/src/vanta.fog.js'

export function AnimatedBackground({ theme }: { theme: 'light' | 'dark' }) {
  const background = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!background.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let effect: { destroy: () => void } | undefined
    let cancelled = false
    async function start() {
      try {
        const target = background.current
        if (!target) return
        let create = FOG
        if (theme === 'dark') {
          Object.assign(window, { THREE })
          create = (await import('vanta/src/vanta.dots.js')).default
        }
        if (cancelled) return
        effect = theme === 'dark'
          ? create({ el: target, THREE, mouseControls: false, touchControls: false, gyroControls: false, backgroundColor: 0x171321, color: 0x9372cd, color2: 0xb68aca, size: 2, spacing: 26, showLines: false, scaleMobile: 2 })
          : create({ el: target, THREE, mouseControls: false, touchControls: false, gyroControls: false, highlightColor: 0xe9e9fc, midtoneColor: 0x5a49be, lowlightColor: 0x8359c5, baseColor: 0x625acf, blurFactor: 0.43, speed: 3.5, zoom: 2.1, scaleMobile: 2 })
      } catch (error) { console.warn('Vanta background unavailable', error) }
    }
    void start()
    return () => { cancelled = true; effect?.destroy() }
  }, [theme])
  return <div className="animatedBackground" ref={background} aria-hidden="true" />
}

export function Mascot({ side, shy }: { side: 'left' | 'right'; shy: boolean }) {
  return <div className={'mascot mascot-' + side + (shy ? ' shy' : '')} aria-hidden="true">
    <span className="mascotShadow" />
    <span className="mascotArm armLeft" /><span className="mascotArm armRight" />
    <div className="mascotBody"><div className="mascotFace">
      <span className="mascotEyes"><i /><i /></span><span className="mascotCheek cheekLeft" /><span className="mascotCheek cheekRight" />
      <span className="mascotNose" /><span className="mascotSmile" />
    </div></div>
    <span className="mascotFoot footLeft" /><span className="mascotFoot footRight" />
  </div>
}
