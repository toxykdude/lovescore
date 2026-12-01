import { useMemo, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { History as HistoryIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useRoom } from '../state/RoomProvider'
import { useT } from '../i18n'
import { PageHeader } from '../components/layout/AppShell'
import { EmptyState } from '../components/ui/EmptyState'
import { Segmented } from '../components/ui/Segmented'
import { Select } from '../components/ui/Field'
import { EntryCard } from '../components/entries/EntryCard'
import { CustomEntrySheet, EntrySheet } from '../components/entries/EntrySheets'
import type { Entry } from '../lib/types'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { mergePending } from './HomePage'

type Person = 'all' | 'me' | 'partner'
type Kind = 'all' | 'good' | 'bad'
type State = 'all' | 'active' | 'disputed' | 'forgiven'

export function FeedPage() {
  const { t, tc } = useT()
  useDocumentTitle(t('feed.docTitle'))
  const { room, me, partner, pending } = useRoom()
  const [person, setPerson] = useState<Person>('all')
  const [kind, setKind] = useState<Kind>('all')
  const [state, setState] = useState<State>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Entry | null>(null)
  const reduce = useReducedMotion()

  const entries = useMemo(() => (room ? mergePending(room.entries, pending) : []), [room, pending])
  const queuedIds = useMemo(() => new Set(pending.map((p) => p.id)), [pending])
  const filtered = entries.filter((e) => {
    if (person === 'me' && e.actor_id !== me?.id) return false
    if (person === 'partner' && e.actor_id !== partner?.id) return false
    if (kind === 'good' && e.points < 0) return false
    if (kind === 'bad' && e.points > 0) return false
    if (state !== 'all' && e.status !== state) return false
    return true
  })

  if (!room || !me) return null
  const openEntry = entries.find((e) => e.id === openId) ?? null
  const goodCount = entries.filter((e) => e.points > 0).length

  return (
    <>
      <PageHeader
        title={t('feed.title')}
        emoji="📜"
        subtitle={tc('feed.subtitle', entries.length, { good: goodCount })}
        right={
          <Link to="/history" aria-label={t('feed.historyAria')} className="rounded-full p-2 text-muted hover:bg-line hover:text-ink">
            <HistoryIcon className="size-5" aria-hidden />
          </Link>
        }
      />
      <div className="space-y-3">
        <Segmented<Person>
          label={t('feed.person')}
          value={person}
          onChange={setPerson}
          className="w-full"
          options={[
            { value: 'all', label: t('feed.everyone') },
            { value: 'me', label: me.display_name },
            ...(partner ? [{ value: 'partner' as const, label: partner.display_name }] : []),
          ]}
        />
        <div className="flex gap-2">
          <div className="flex-1">
            <Segmented<Kind>
              label={t('feed.kind')}
              value={kind}
              onChange={setKind}
              className="w-full"
              options={[
                { value: 'all', label: t('feed.all') },
                { value: 'good', label: t('feed.good') },
                { value: 'bad', label: t('feed.bad') },
              ]}
            />
          </div>
          <div className="w-40">
            <Select label={t('feed.status')} hideLabel value={state} onChange={(e) => setState(e.target.value as State)}>
              <option value="all">{t('feed.anyStatus')}</option>
              <option value="active">{t('feed.counted')}</option>
              <option value="disputed">{t('feed.disputed')}</option>
              <option value="forgiven">{t('feed.forgiven')}</option>
            </Select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon="🌱" title={t('feed.emptyTitle')}>
            {entries.length === 0 ? t('feed.emptyNoEntries') : t('feed.emptyFiltered')}
          </EmptyState>
        ) : (
          <ul className="space-y-2" aria-label={t('feed.listAria')}>
            <AnimatePresence initial={false}>
              {filtered.map((e) => (
                <motion.li
                  key={e.id}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                >
                  <EntryCard entry={e} players={room.players} queued={queuedIds.has(e.id)} onOpen={() => setOpenId(e.id)} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>
      <EntrySheet entry={openEntry} onClose={() => setOpenId(null)} onEdit={(e) => (setEditing(e), setOpenId(null))} />
      <CustomEntrySheet open={Boolean(editing)} onClose={() => setEditing(null)} editing={editing} onSubmitDone={() => setEditing(null)} />
    </>
  )
}
