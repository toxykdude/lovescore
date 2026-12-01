// Renders public/favicon.svg into the PNG sizes the PWA manifest needs.
// Usage: npm run icons (requires devDependency `sharp`).
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const svg = readFileSync(join(root, 'public', 'favicon.svg'))
const out = (name) => join(root, 'public', 'icons', name)

// Maskable icons need a safe zone: the heart sits inside the inner 80% circle.
const maskable = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="#c9306a"/>
  <g transform="translate(50 50) scale(0.7) translate(-50 -50)">
    <path d="M50 74c-2-1.6-22-14.2-22-29.4C28 36 35 30 43 30c3.6 0 6.4 2.3 7 4.2.6-1.9 3.4-4.2 7-4.2 8 0 15 6 15 14.6C72 59.8 52 72.4 50 74z" fill="#fff"/>
  </g>
</svg>`

// Shortcut icon: the heart on a soft background (vector, so it renders anywhere).
const hug = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="24" fill="#fde9f0"/>
  <path d="M50 74c-2-1.6-22-14.2-22-29.4C28 36 35 30 43 30c3.6 0 6.4 2.3 7 4.2.6-1.9 3.4-4.2 7-4.2 8 0 15 6 15 14.6C72 59.8 52 72.4 50 74z" fill="#c9306a"/>
</svg>`

await Promise.all([
  sharp(svg, { density: 384 }).resize(192, 192).png().toFile(out('icon-192.png')),
  sharp(svg, { density: 384 }).resize(512, 512).png().toFile(out('icon-512.png')),
  sharp(Buffer.from(maskable), { density: 384 }).resize(512, 512).png().toFile(out('icon-maskable-512.png')),
  sharp(svg, { density: 384 }).resize(180, 180).png().toFile(join(root, 'public', 'apple-touch-icon.png')),
  sharp(Buffer.from(hug), { density: 384 }).resize(96, 96).png().toFile(out('shortcut-hug.png')),
])
const files = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'shortcut-hug.png']
for (const f of files) {
  const info = await sharp(out(f)).metadata()
  console.log(`${f}: ${info.width}x${info.height}`)
}
writeFileSync(join(root, 'public', 'icons', '.gitkeep'), '')
