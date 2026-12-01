import { useEffect, useRef, useState } from 'react'
import { animate, useReducedMotion } from 'motion/react'

/** Tweens a displayed number to its new value; instant when the user prefers reduced motion. */
export function useAnimatedNumber(value: number, duration = 0.5): number {
  const reduce = useReducedMotion()
  const [display, setDisplay] = useState(value)
  const current = useRef(value)

  useEffect(() => {
    if (reduce) {
      current.current = value
      setDisplay(value)
      return
    }
    const controls = animate(current.current, value, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => {
        current.current = v
        setDisplay(Math.round(v))
      },
    })
    return () => controls.stop()
  }, [value, duration, reduce])

  return display
}
