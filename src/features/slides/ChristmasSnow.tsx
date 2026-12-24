import type { CSSProperties } from 'react'
import { SAFE_X, SAFE_Y } from './canvas'
import './ChristmasSnow.css'

// Снег уже распределён по высоте при включении, а движение не сбрасывается
// при переходе между учебными слайдами.
const FLAKES = [
  { x: 14, size: 15, duration: 32, delay: -6, drift: 5, rest: 9 },
  { x: 72, size: 6, duration: 27, delay: -18, drift: -4, rest: 24 },
  { x: 38, size: 18, duration: 37, delay: -29, drift: 5, rest: 40 },
  { x: 82, size: 11, duration: 29, delay: -8, drift: -5, rest: 56 },
  { x: 54, size: 7, duration: 34, delay: -23, drift: 4, rest: 72 },
  { x: 24, size: 13, duration: 31, delay: -15, drift: -4, rest: 87 },
]

type SnowLaneName = 'left' | 'right' | 'top' | 'title-top' | 'title-bottom'

function SnowLane({ name, style }: { name: SnowLaneName; style?: CSSProperties }) {
  return (
    <div className={`christmas-snow-lane christmas-snow-lane-${name}`} style={style}>
      {FLAKES.map((flake) => (
        <span
          key={flake.x}
          className={flake.size < 10 ? 'christmas-snowflake christmas-snowflake-dot' : 'christmas-snowflake'}
          style={{
            left: `${flake.x}%`,
            '--flake-size': `${flake.size}px`,
            '--flake-duration': `${flake.duration}s`,
            '--flake-delay': `${flake.delay}s`,
            '--flake-drift': `${flake.drift}px`,
            '--flake-rest': `${flake.rest}%`,
          } as CSSProperties}
        />
      ))}
    </div>
  )
}

export function ChristmasSnow({ title }: { title: boolean }) {
  return (
    <div className="christmas-snow" aria-hidden="true">
      <SnowLane name="left" />
      <SnowLane name="right" style={{ height: SAFE_Y }} />
      {title ? (
        <>
          <SnowLane name="title-top" />
          <SnowLane name="title-bottom" style={{ width: SAFE_X - 72 }} />
        </>
      ) : <SnowLane name="top" />}
    </div>
  )
}
