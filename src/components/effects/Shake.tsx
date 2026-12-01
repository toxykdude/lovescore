import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'

/** Soft horizontal shake when something unpleasant is logged. Skipped under reduced motion. */
export function Shake({ trigger, children }: { trigger: number; children: ReactNode }) {
  const reduce = useReducedMotion()
  const [shake, setShake] = useState(0)
  useEffect(() => {
    if (!trigger) return
    setShake((n) => n + 1)
    const t = setTimeout(() => setShake(0), 450)
    return () => clearTimeout(t)
  }, [trigger])
  const shaking = shake > 0 && !reduce
  return (
    <motion.div animate={shaking ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }} transition={{ duration: 0.4 }}>
      {children}
    </motion.div>
  )
}
