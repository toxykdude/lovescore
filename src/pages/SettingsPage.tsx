import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, History as HistoryIcon, Plus, Trash2, Pencil, LogOut, RotateCcw, Sparkles, Users, Handshake } from 'lucide-react'
import { useRoom } from '../state/RoomProvider'
import { useT } from '../i18n'
import { PageHeader } from '../components/layout/AppShell'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Chip } from '../components/ui/Chip'
import { Segmented } from '../components/ui/Segmented'
import { Field, EmojiPicker } from '../components/ui/Field'
import { Avatar } from '../components/ui/Avatar'
import { LanguageToggle } from '../components/ui/LanguageToggle'
import { Sheet } from '../components/ui/Sheet'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { useToast } from '../state/ToastProvider'
import { exportJson, toCsv, download, stamp } from '../lib/export'
import { DAILY_NEG_CAP, MAX_POINTS } from '../lib/scoring'
import { applyTheme, getTheme, watchSystemTheme, type Theme } from '../lib/theme'
import { serverUrl, supabaseConfigured } from '../lib/repo'
import { DEMO_NOTE } from '../lib/demo'
import type { Category, CategoryInput, Player, ProfilePatch } from '../lib/types'
import { mergePending } from './HomePage'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

const COLORS = ['#e0457b', '#2f80ed', '#22a06b', '#f2994a', '#7c5cff', '#0ea5b7', '#d14d4d', '#8a5200']

export function SettingsPage() {
  const { t, tc } = useT()
  useDocumentTitle(t('settings.docTitle'))
  const { room, me, partner, pending, actions, mode, status } = useRoom()
  const toast = useToast()
  const [theme, setTheme] = useState<Theme>(getTheme())
  const [confirm, setConfirm] = useState<'season' | 'demo-remove' | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => watchSystemTheme(() => setTheme(getTheme())), [])
  if (!room || !me) return null
  const entries = mergePending(room.entries, pending)
  const demoCount = entries.filter((e) => e.note === DEMO_NOTE).length
  const other = partner

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={t('settings.title')} emoji="⚙️" />
      <div className="space-y-4">
        <ProfileCard me={me} />
        <PresetsCard categories={room.categories} />
        <Link to="/rewards" className="block rounded-card bg-card p-4 shadow-card hover:brightness-95">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg">{t('settings.rewards')}</h2>
              <p className="text-sm text-muted">{t('settings.rewardsBody')}</p>
            </div>
            <span className="text-2xl" aria-hidden>
              🎁
            </span>
          </div>
        </Link>
        <Card>
          <h2 className="mb-3 font-display text-lg">{t('settings.appearance')}</h2>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold">{t('common.language')}</span>
            <LanguageToggle />
          </div>
          <Segmented<Theme>
            label={t('settings.theme')}
            value={theme}
            onChange={(th) => {
              applyTheme(th)
              setTheme(th)
            }}
            className="w-full"
            options={[
              { value: 'light', label: t('theme.light') },
              { value: 'dark', label: t('theme.dark') },
              { value: 'system', label: t('theme.system') },
            ]}
          />
        </Card>

        <Card>
          <h2 className="font-display text-lg">{t('settings.health')}</h2>
          <p className="mt-1 text-sm text-muted">{t('settings.healthBody')}</p>
          <div className="mt-3 space-y-2">
            <Button full variant={room.couple.frozen ? 'primary' : 'secondary'} onClick={() => void run(() => actions.setFrozen(!room.couple.frozen))} loading={busy}>
              <Handshake className="size-4" aria-hidden /> {room.couple.frozen ? t('settings.liftPeace') : t('settings.peace')}
            </Button>
            {room.couple.frozen && room.couple.frozen_by && <p className="text-xs text-muted">{t('settings.peaceCalledBy', { name: room.players.find((p) => p.id === room.couple.frozen_by)?.display_name ?? '' })}</p>}
            <Button full variant="ghost" onClick={() => setConfirm('season')}>
              <RotateCcw className="size-4" aria-hidden /> {t('settings.resetSeason')}
            </Button>
            <p className="text-xs text-muted">{t('settings.capInfo', { cap: DAILY_NEG_CAP })}</p>
          </div>
        </Card>

        <Card>
          <h2 className="font-display text-lg">{t('settings.data')}</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => download(`lovescore-${stamp()}.csv`, toCsv(entries, room.players), 'text/csv')}>
              <Download className="size-4" aria-hidden /> CSV
            </Button>
            <Button variant="secondary" onClick={() => download(`lovescore-${stamp()}.json`, exportJson(entries, room.players, room.couple), 'application/json')}>
              <Download className="size-4" aria-hidden /> JSON
            </Button>
            <Button variant="ghost" onClick={() => void run(() => actions.loadDemo())} disabled={busy}>
              <Sparkles className="size-4" aria-hidden /> {t('settings.loadDemo')}
            </Button>
            <Button variant="ghost" onClick={() => setConfirm('demo-remove')} disabled={busy || demoCount === 0}>
              <Trash2 className="size-4" aria-hidden /> {t('settings.removeDemo', { count: demoCount })}
            </Button>
          </div>
          <Link to="/history" className="mt-3 flex items-center justify-center gap-2 rounded-2xl py-2 text-sm font-semibold text-accent">
            <HistoryIcon className="size-4" aria-hidden /> {t('settings.history')}
          </Link>
        </Card>

        <Card>
          <h2 className="font-display text-lg">{t('settings.account')}</h2>
          <dl className="mt-2 space-y-1.5 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-muted">{t('settings.mode')}</dt>
              <dd className="font-semibold">{mode === 'local' ? t('settings.modeLocal') : mode === 'http' ? t('settings.modeHttp') : t('settings.modeSupabase')}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">{t('settings.roomCode')}</dt>
              <dd className="font-mono font-semibold tracking-widest">{room.couple.invite_code}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">{t('settings.players')}</dt>
              <dd className="font-semibold">{room.players.length > 1 ? room.players.map((p) => p.display_name).join(' & ') : t('settings.justYou')}</dd>
            </div>
          </dl>
          {mode === 'http' && <p className="mt-3 text-xs text-muted">{t('settings.httpNote')}</p>}
          <div className="mt-3 space-y-2">
            {mode === 'http' && (
              <Button full variant="ghost" onClick={() => void run(() => actions.signOut())} loading={busy}>
                <LogOut className="size-4" aria-hidden /> {t('settings.forgetDevice')}
              </Button>
            )}
            {mode === 'http' && (
              <Button full variant="ghost" onClick={() => actions.setMode('local')}>
                {t('settings.tryDemo')}
              </Button>
            )}
            {mode === 'local' && serverUrl() && (
              <Button full variant="ghost" onClick={() => actions.setMode('http')}>
                {t('settings.useServer')}
              </Button>
            )}
            {mode === 'local' && (
              <Button full variant="secondary" onClick={() => other && void actions.switchDemoUser(other.id)} disabled={!other}>
                <Users className="size-4" aria-hidden /> {other ? t('settings.viewAs', { name: other.display_name }) : t('nav.feed')}
              </Button>
            )}
            {supabaseConfigured() ? (
              mode === 'local' ? (
                <Button full variant="ghost" onClick={() => actions.setMode('supabase')} disabled={status !== 'ready'}>
                  {t('settings.connectReal')}
                </Button>
              ) : (
                <>
                  <Button full variant="ghost" onClick={() => void run(() => actions.signOut())} loading={busy}>
                    <LogOut className="size-4" aria-hidden /> {t('settings.signOut')}
                  </Button>
                  <Button full variant="ghost" onClick={() => actions.setMode('local')}>
                    {t('settings.tryDemo')}
                  </Button>
                </>
              )
            ) : (
              <p className="text-xs text-muted">{t('settings.demoNote')}</p>
            )}
          </div>
        </Card>

        <Card className="border border-dashed border-line bg-transparent shadow-none">
          <p className="text-center text-sm leading-relaxed text-muted">{t('settings.disclaimer')}</p>
          <p className="mt-2 text-center text-xs text-muted">v{__APP_VERSION__}</p>
        </Card>
      </div>

      <ConfirmDialog
        open={confirm === 'season'}
        title={t('settings.seasonTitle')}
        message={t('settings.seasonMsg')}
        confirmLabel={t('settings.seasonConfirm')}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          void run(() => actions.resetSeason())
          setConfirm(null)
        }}
      />
      <ConfirmDialog
        open={confirm === 'demo-remove'}
        title={t('settings.demoTitle')}
        message={t('settings.demoMsg', { count: demoCount })}
        confirmLabel={t('settings.demoConfirm')}
        danger
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          void run(async () => {
            const n = await actions.removeDemo()
            if (n !== null) toast.show(tc('settings.demoRemoved', n), 'good')
          })
          setConfirm(null)
        }}
      />
    </>
  )
}

function ProfileCard({ me }: { me: Player }) {
  const { actions } = useRoom()
  const { t } = useT()
  const toast = useToast()
  const [name, setName] = useState(me.display_name)
  const [color, setColor] = useState(me.color)
  const [avatar, setAvatar] = useState(me.avatar)
  const [busy, setBusy] = useState(false)
  const dirty = name !== me.display_name || color !== me.color || avatar !== me.avatar
  const save = async () => {
    setBusy(true)
    const patch: ProfilePatch = { display_name: name.trim() || me.display_name, color, avatar }
    const ok = await actions.updateProfile(patch)
    setBusy(false)
    if (ok) toast.show(t('settings.savedLookingGood'), 'good')
  }
  return (
    <Card>
      <div className="mb-3 flex items-center gap-3">
        <Avatar player={{ display_name: name, color, avatar }} size="lg" />
        <div>
          <h2 className="font-display text-lg">{t('settings.profile')}</h2>
          <p className="text-sm text-muted">{t('settings.profileBody')}</p>
        </div>
      </div>
      <div className="space-y-3">
        <Field label={t('settings.name')} value={name} onChange={(e) => setName(e.target.value)} maxLength={24} />
        <div>
          <span className="mb-1.5 block text-sm font-semibold">{t('settings.colour')}</span>
          <div role="radiogroup" aria-label={t('settings.colour')} className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={color.toLowerCase() === c}
                aria-label={t('settings.colourAria', { color: c })}
                onClick={() => setColor(c)}
                className={`size-9 rounded-full transition-transform ${color.toLowerCase() === c ? 'scale-110 ring-2 ring-ink ring-offset-2 ring-offset-card' : ''}`}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-semibold">{t('settings.avatar')}</span>
          <EmojiPicker value={avatar} onChange={setAvatar} label={t('settings.avatarAria')} />
        </div>
        <Button full onClick={() => void save()} loading={busy} disabled={!dirty}>
          {t('settings.saveProfile')}
        </Button>
      </div>
    </Card>
  )
}

function PresetsCard({ categories }: { categories: Category[] }) {
  const { actions } = useRoom()
  const { t } = useT()
  const [editing, setEditing] = useState<Category | null>(null)
  const [creating, setCreating] = useState(false)
  const save = async (input: CategoryInput) => {
    const ok = await actions.saveCategory(input)
    if (ok) {
      setEditing(null)
      setCreating(false)
    }
    return ok
  }
  return (
    <Card>
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h2 className="font-display text-lg">{t('settings.presets')}</h2>
          <p className="text-sm text-muted">{t('settings.presetsBody', { max: MAX_POINTS })}</p>
        </div>
        <Button size="sm" onClick={() => setCreating(true)} aria-label={t('settings.newPresetAria')}>
          <Plus className="size-4" aria-hidden />
        </Button>
      </div>
      <ul className="divide-y divide-line">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-2">
            <span className="text-xl" aria-hidden>
              {c.emoji}
            </span>
            <span className="flex-1 truncate text-[15px]">{c.name}</span>
            <Chip tone={c.type === 'good' ? 'good' : 'bad'}>
              {c.default_points > 0 ? '+' : ''}
              {c.default_points}
            </Chip>
            <button onClick={() => setEditing(c)} aria-label={t('settings.editPresetAria', { name: c.name })} className="rounded-full p-2 text-muted hover:bg-line hover:text-ink">
              <Pencil className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <CategorySheet open={creating || Boolean(editing)} category={editing} onClose={() => (setEditing(null), setCreating(false))} onSave={save} onDelete={actions.deleteCategory} />
    </Card>
  )
}

function CategorySheet({
  open,
  category,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean
  category: Category | null
  onClose: () => void
  onSave: (input: CategoryInput) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
}) {
  const { t } = useT()
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('✨')
  const [points, setPoints] = useState(3)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setName(category?.name ?? '')
      setEmoji(category?.emoji ?? '✨')
      setPoints(category?.default_points ?? 3)
    }
  }, [open, category])
  const submit = async () => {
    setBusy(true)
    const ok = await onSave({ id: category?.id, name, emoji, default_points: points, type: points > 0 ? 'good' : 'bad', sort: category?.sort ?? 99 })
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={category ? t('settings.presetEdit') : t('settings.presetNew')}
      footer={
        <>
          {category && (
            <Button variant="danger" onClick={() => void onDelete(category.id).then(onClose)} disabled={busy}>
              <Trash2 className="size-4" aria-hidden /> {t('common.delete')}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={busy} disabled={!name.trim() || points === 0}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t('settings.name')} value={name} onChange={(e) => setName(e.target.value)} maxLength={30} />
        <div>
          <span className="mb-1.5 block text-sm font-semibold">{t('settings.presetEmoji')}</span>
          <EmojiPicker value={emoji} onChange={setEmoji} label={t('settings.presetEmoji')} />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-sm font-semibold">{t('settings.presetPoints')}</span>
            <span className={`tabular font-display text-2xl ${points > 0 ? 'text-good-text' : 'text-bad-text'}`}>{points > 0 ? `+${points}` : points}</span>
          </div>
          <input type="range" min={-10} max={10} step={1} value={points} onChange={(e) => setPoints(Number(e.target.value))} aria-label={t('settings.presetDefaultPoints')} className="w-full accent-[var(--accent)]" />
          <div className="mt-1 flex justify-between text-xs text-muted">
            <span>-10</span>
            <span>0</span>
            <span>+10</span>
          </div>
        </div>
        {category && <p className="text-xs text-muted">{t('settings.presetDeleteHint')}</p>}
      </div>
    </Sheet>
  )
}
