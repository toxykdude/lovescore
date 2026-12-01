import { initials } from '../../lib/format'
import type { Player } from '../../lib/types'

export function Avatar({ player, size = 'md', ring }: { player: Pick<Player, 'display_name' | 'avatar' | 'color'>; size?: 'sm' | 'md' | 'lg'; ring?: boolean }) {
  const px = { sm: 'size-8 text-lg', md: 'size-11 text-2xl', lg: 'size-14 text-3xl' }[size]
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${px} ${ring ? 'ring-[3px] ring-card' : ''}`}
      style={{ background: player.color }}
      aria-hidden
    >
      {player.avatar || initials(player.display_name)}
    </span>
  )
}
