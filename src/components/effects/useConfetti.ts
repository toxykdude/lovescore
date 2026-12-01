import { useCallback } from 'react'
import { useReducedMotion } from 'motion/react'
import confetti from 'canvas-confetti'

const PALETTE = ['#e0457b', '#ff8fab', '#7c5cff', '#f6c344', '#3ccf8e', '#2f80ed']

/** Confetti burst for big wins. Respects prefers-reduced-motion (no-op then). */
export function useConfetti() {
  const reduce = useReducedMotion()
  return useCallback(
    (intensity: 'small' | 'big' = 'small') => {
      if (reduce || typeof document === 'undefined') return
      const base = { colors: PALETTE, disableForReducedMotion: true, zIndex: 70 }
      if (intensity === 'small') {
        confetti({ ...base, particleCount: 40, spread: 60, origin: { y: 0.7 }, scalar: 0.9 })
        return
      }
      confetti({ ...base, particleCount: 90, angle: 60, spread: 70, origin: { x: 0, y: 0.8 } })
      confetti({ ...base, particleCount: 90, angle: 120, spread: 70, origin: { x: 1, y: 0.8 } })
    },
    [reduce],
  )
}
