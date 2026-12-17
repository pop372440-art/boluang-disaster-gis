// LINE messages inherit the official profile. Only the emblem endpoint needs a URL.
export function profileImageUrl(pictureUrl: string) {
  const url = new URL(pictureUrl)
  if (url.protocol !== 'https:' || !/(^|\.)(line-scdn\.net|line\.me|line-apps\.com)$/.test(url.hostname)) {
    throw new Error('Unexpected LINE profile image URL')
  }
  return url
}
