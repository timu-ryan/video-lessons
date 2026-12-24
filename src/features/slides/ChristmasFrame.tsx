import type { SlideType } from './types'
import { SAFE_X, SAFE_Y } from './canvas'
import { ChristmasSnow } from './ChristmasSnow'
import './ChristmasFrame.css'

export const CHRISTMAS_LESSON_ID = 't1'

/** Праздничное оформление тематического урока о Рождестве. */
export function ChristmasFrame({ slideType, snow }: { slideType: SlideType; snow: boolean }) {
  return (
    <div className="christmas-frame" aria-hidden="true">
      <div className="christmas-frame-top" />
      <div className="christmas-frame-left" />
      <div className="christmas-frame-right" style={{ height: SAFE_Y }} />
      <div className="christmas-frame-bottom" style={{ width: SAFE_X }} />
      {slideType === 'title' && (
        <>
          <div className="christmas-frame-title-left" />
          <div className="christmas-frame-title-right" />
          <div className="christmas-frame-title-bottom" />
        </>
      )}
      {slideType === 'final' && <div className="christmas-frame-final" style={{ top: SAFE_Y - 184 }} />}
      {snow && <ChristmasSnow title={slideType === 'title'} />}
    </div>
  )
}
