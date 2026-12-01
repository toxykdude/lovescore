import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChartColumn } from 'lucide-react'
import { useRoom } from '../state/RoomProvider'
import { useToast } from '../state/ToastProvider'
import { useConfetti } from '../components/effects/useConfetti'
import { Shake } from '../components/effects/Shake'
import { PageHeader } from '../components/layout/AppShell'
import { HomeSkeleton } from '../components/ui/Skeleton'
import { Button } from '../components/ui/Button'
import { Avatar } from '../components/ui/Avatar'
import { RangeToggle } from '../components/scoreboard/RangeToggle'
import { ScoreBoard } from '../components/scoreboard/ScoreBoard'
import { BalanceNudge, PendingConfirm } from '../components/scoreboard/Nudges'
import { QuickAdd, type Who } from '../components/entries/QuickAdd'
import { CustomEntrySheet, EntrySheet } from '../components/entries/EntrySheets'
import { EntryCard } from '../components/entries/EntryCard'
import { InviteCard } from '../components/invite/InviteCard'
import { rangeStart, awaitingMyResponse, needsBalanceNudge, totals } from '../lib/scoring'
import type { Category, Entry, Range, Status } from '../lib/types'
import { signed } from '../lib/format'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

/** Server entries plus anything still queued offline, de-duplicated by id. */
export function mergePending(entries: Entry[], pending: Entry[]): Entry[] {
  const seen = new Set(entries.map((e) => e.id))
  return [...entries, ...pending.filter((p) => !seen.has(p.id))].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}

export function HomePage() {
  useDocumentTitle('Home')
  const { room, me, partner, pending, actions, online, stale } = useRoom()
  const toast = useToast()
  const confetti = useConfetti()
  const [params, setParams] = useSearchParams()
  const [range, setRange] = useState<Range>('week')
  const [who, setWho] = useState<Who>('me')
  const [custom, setCustom] = useState<{ open: boolean; category: Category | null; who: Who }>({ open: false, category: null, who: 'me' })
  const [openId, setOpenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Entry | null>(null)
  const [shake, setShake] = useState(0)
  const [dismissed, setDismissed] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(`lovescore.dismissed.${me?.id}`) ?? '[]')
    } catch {
      return []
    }
  })

  // PWA shortcut "Log a hug" → /?quick=hug opens the custom sheet with Hug preselected.
  useEffect(() => {
    const quick = params.get('quick')
    if (!quick || !room) return
    const cat = room.categories.find((c) => c.name.toLowerCase() === quick)
    setCustom({ open: true, category: cat ?? null, who: 'me' })
    setParams({}, { replace: true })
  }, [params, room, setParams])

  const entries = useMemo(() => (room ? mergePending(room.entries, pending) : []), [room, pending])

  if (!room || !me) {
    return (
      <>
        <PageHeader title="LoveScore" emoji="💞" />
        <HomeSkeleton />
      </>
    )
  }

  const players = room.players
  const from = rangeStart(range, room.couple.season_start)
  const t = totals(entries, players.map((p) => p.id), from)
  const actor = who === 'me' ? me : partner
  const awaiting = awaitingMyResponse(entries, me.id).filter((e) => !dismissed.includes(e.id))
  const nudge = needsBalanceNudge(entries)
  const openEntry = entries.find((e) => e.id === openId) ?? null
  const hug = room.categories.find((c) => c.type === 'good' && /hug/i.test(c.name)) ?? room.categories.find((c) => c.type === 'good')

  const log = async (cat: Category, forWho: Who = who) => {
    if (!partner) {
      toast.show('Invite your partner first — every deed is for someone 💞', 'info')
      return
    }
    const doer = forWho === 'me' ? me : partner
    const receiver = forWho === 'me' ? partner : me
    const entry = await actions.addEntry({ actor_id: doer.id, target_id: receiver.id, category_id: cat.id, category_label: `${cat.emoji} ${cat.name}`, points: cat.default_points })
    if (!entry) return
    if (cat.default_points > 0) {
      if (cat.default_points >= 7) confetti('big')
      else confetti('small')
      toast.show(`${cat.emoji} ${cat.name} ${signed(cat.default_points)} for ${doer.display_name}`, 'good')
    } else {
      setShake((k) => k + 1)
      toast.show(`${cat.emoji} ${cat.name} ${signed(cat.default_points)} for ${doer.display_name}`, 'info')
    }
  }

  const dismiss = (id: string) => {
    const next = [...dismissed, id]
    setDismissed(next)
    try {
      localStorage.setItem(`lovescore.dismissed.${me.id}`, JSON.stringify(next))
    } catch {
      /* ignore */
    }
    toast.show('Fair enough. Moving on 💞', 'good')
  }
  const setStatus = async (id: string, status: Status, comment?: string) => {
    const ok = await actions.setEntryStatus(id, status, comment)
    if (ok) dismiss(id)
  }

  return (
    <>
      <PageHeader
        title={room.couple.frozen ? 'Paused' : 'Scoreboard'}
        emoji={room.couple.frozen ? '🕊️' : '🏆'}
        subtitle={`${me.display_name}${partner ? ` & ${partner.display_name}` : ''}`}
        right={
          <div className="flex items-center gap-1" role="group" aria-label="Players">
            {players.map((p) => (
              <Avatar key={p.id} player={p} size="sm" ring />
            ))}
          </div>
        }
      />

      <div className="space-y-4">
        {!partner && <InviteCard code={room.couple.invite_code} />}

        <RangeToggle value={range} onChange={setRange} />
        <Shake trigger={shake}>
          <ScoreBoard players={players} entries={entries} totals={t} range={range} />
        </Shake>

        {awaiting.length > 0 && partner && <PendingConfirm entries={awaiting.slice(0, 2)} actor={partner} onStatus={(id, s, c) => void setStatus(id, s, c)} onDismiss={dismiss} />}

        {nudge && hug && partner && <BalanceNudge onHug={() => void log(hug, 'me')} canHug={!room.couple.frozen && online} partnerName={partner.display_name} />}

        {room.couple.frozen ? (
          <div className="rounded-card border border-info/30 bg-info-soft/60 p-5 text-center text-sm">
            <p className="font-semibold">Scoring is paused while the peace treaty is on.</p>
            <p className="mt-1 text-muted">Lift it in Settings when you're both ready.</p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => void actions.setFrozen(false)}>
              Lift the treaty
            </Button>
          </div>
        ) : (
          <QuickAdd
            categories={room.categories}
            actor={actor ?? me}
            partnerName={partner?.display_name ?? 'Partner'}
            who={who}
            onWhoChange={setWho}
            onPick={(c) => void log(c)}
            onCustom={() => setCustom({ open: true, category: null, who })}
            recentEntries={entries}
            disabled={!partner || stale}
          />
        )}

        {entries.length > 0 && (
          <section aria-labelledby="recent-h" className="space-y-2">
            <h2 id="recent-h" className="font-display text-xl">
              Recently logged
            </h2>
            {entries.slice(0, 6).map((e) => (
              <EntryCard key={e.id} entry={e} players={players} queued={pending.some((p) => p.id === e.id)} onOpen={() => setOpenId(e.id)} />
            ))}
            <Link to="/feed" className="block rounded-2xl py-2 text-center text-sm font-semibold text-accent">
              See everything →
            </Link>
          </section>
        )}
        {entries.length === 0 && partner && (
          <div className="rounded-card border border-dashed border-line bg-card/60 px-6 py-8 text-center">
            <p className="font-display text-lg">Nothing logged yet</p>
            <p className="mt-1 text-sm text-muted">Tap a preset above. {who === 'me' ? 'You go first.' : `Give ${partner.display_name} some credit.`}</p>
          </div>
        )}

        <Link to="/stats" className="flex items-center justify-center gap-2 rounded-card bg-card py-3 text-sm font-semibold text-muted shadow-card hover:text-ink">
          <ChartColumn className="size-4" aria-hidden /> See charts & breakdown
        </Link>
        <p className="pt-2 text-center text-xs text-muted">
          Just for fun — never a substitute for talking.{' '}
          <Link to="/settings" className="underline underline-offset-2">
            Settings
          </Link>
        </p>
      </div>

      <CustomEntrySheet
        open={custom.open || Boolean(editing)}
        onClose={() => {
          setCustom((c) => ({ ...c, open: false }))
          setEditing(null)
        }}
        initialCategory={custom.category}
        initialWho={custom.who}
        editing={editing}
        onSubmitDone={() => setEditing(null)}
      />
      <EntrySheet entry={openEntry} onClose={() => setOpenId(null)} onEdit={(e) => (setEditing(e), setOpenId(null))} />
    </>
  )
}
