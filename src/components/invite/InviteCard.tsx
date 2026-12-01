import { useEffect, useState } from 'react'
import { Check, Copy, QrCode, Share2 } from 'lucide-react'
import QRCode from 'qrcode'
import { useRoom } from '../../state/RoomProvider'
import { shareText } from '../../lib/share'
import { useT } from '../../i18n'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

/** Shown while waiting for the partner: code, link, QR, share. */
export function InviteCard({ code }: { code: string }) {
  const { repo } = useRoom()
  const { t } = useT()
  const [qr, setQr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const url = repo.inviteUrl(code)

  useEffect(() => {
    let alive = true
    QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: '#2b2140', light: '#ffffff' } })
      .then((dataUrl) => alive && setQr(dataUrl))
      .catch(() => alive && setQr(null))
    return () => {
      alive = false
    }
  }, [url])

  const flashCopied = () => {
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  const share = async () => {
    const result = await shareText({ title: t('invite.shareTitle'), text: t('invite.shareText', { code }), url })
    if (result === 'copied') flashCopied()
  }

  return (
    <Card className="text-center">
      <h2 className="font-display text-xl">{t('invite.title')}</h2>
      <p className="mt-1 text-sm text-muted">{t('invite.body')}</p>
      <p className="mt-4 select-all font-mono text-4xl font-bold tracking-[0.25em]" aria-label={t('invite.codeAria', { code })}>
        {code}
      </p>
      {qr && <img src={qr} alt={t('invite.qrAlt', { url })} className="mx-auto mt-4 size-44 rounded-xl bg-white p-1" width={176} height={176} />}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => void share()}>
          <Share2 className="size-4" aria-hidden /> {t('invite.share')}
        </Button>
        <Button
          variant="ghost"
          onClick={async () => {
            await navigator.clipboard.writeText(url)
            flashCopied()
          }}
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? t('common.copied') : t('common.copyLink')}
        </Button>
      </div>
      <p className="mt-3 inline-flex items-center gap-1 text-xs text-muted">
        <QrCode className="size-3.5" aria-hidden /> {t('invite.scanHint')}
      </p>
    </Card>
  )
}
