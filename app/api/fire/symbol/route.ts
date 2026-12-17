import sharp from 'sharp'

// Render at 4x so the small LINE images stay crisp on high-density displays.
const flame = `
  <rect width="64" height="64" rx="19" fill="#FFF0DE"/>
  <path fill="#CA4017" d="M31 7C36 20 13 24 14 40C14 50 22 56 32 56C43 56 51 48 50 37C50 30 46 23 42 20C43 26 41 29 39 30C41 20 37 12 31 7Z"/>
  <path fill="#FFAD28" d="M31 54C20 53 17 41 25 33Q25 39 28 40Q27 34 34 26C33 35 44 38 41 47Q39 54 31 54Z"/>
  <path fill="#FFF6CE" d="M32 54Q23 52 32 41Q41 52 32 54Z"/>`
const air = `
  <rect width="64" height="64" rx="19" fill="#065571"/>
  <g fill="none" stroke="#FFFFFF" stroke-width="4.3" stroke-linecap="round">
    <path d="M13 26H32A6 6 0 1 0 26 19"/>
    <path d="M19 35H46A6 6 0 1 0 41 26"/>
    <path d="M13 44H32A5 5 0 1 1 27 49"/>
  </g>
  <g fill="#6DE9DD">
    <circle cx="16" cy="16" r="3.5"/><circle cx="11" cy="35" r="2.5"/>
    <circle cx="45" cy="45" r="3.5"/><circle cx="52" cy="51" r="2.1"/>
  </g>`

export async function GET(request: Request) {
  const kind = new URL(request.url).searchParams.get('kind')
  if (kind !== 'fire' && kind !== 'air') return new Response(null, {status: 404})
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 64 64">${kind === 'fire' ? flame : air}</svg>`
  const png = await sharp(Buffer.from(svg)).png().toBuffer()
  return new Response(new Uint8Array(png), {headers: {
    'Content-Type': 'image/png',
    'Cache-Control': 'public, max-age=86400, s-maxage=604800',
  }})
}
