import { useEffect, useState } from 'react'
import { Check, Copy, QrCode, Share2 } from 'lucide-react'
import QRCode from 'qrcode'
import { useRoom } from '../../state/RoomProvider'
import { shareText } from '../../lib/share'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

/** Shown while waiting for the partner: code, link, QR, share. */
export function InviteCard({ code }: { code: string }) {
  const { repo } = useRoom()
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

  const share = async () => {
    const result = await shareText({ title: 'Join me on LoveScore', text: `Join our LoveScore room 💞 my code is ${code}`, url })
    if (result === 'copied') {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <Card className="text-center">
      <h2 className="font-display text-xl">Invite your partner</h2>
      <p className="mt-1 text-sm text-muted">They open the link, or enter the code after signing up. Only the two of you can ever see this room.</p>
      <p className="mt-4 select-all font-mono text-4xl font-bold tracking-[0.25em]" aria-label={`Invite code ${code}`}>
        {code}
      </p>
      {qr && <img src={qr} alt={`QR code linking to the room (${url})`} className="mx-auto mt-4 size-44 rounded-xl bg-white p-1" width={176} height={176} />}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => void share()}>
          <Share2 className="size-4" aria-hidden /> Share
        </Button>
        <Button
          variant="ghost"
          onClick={async () => {
            await navigator.clipboard.writeText(url)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }}
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
      </div>
      <p className="mt-3 inline-flex items-center gap-1 text-xs text-muted">
        <QrCode className="size-3.5" aria-hidden /> Scan from their phone camera
      </p>
    </Card>
  )
}
