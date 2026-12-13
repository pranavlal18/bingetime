// ─── Bundled chat sticker catalog ───
// Stickers ship inside the app bundle (assets/stickers/*.webp, 512px
// transparent, ~55–80 KB each). Messages store only the slug + a display
// name snapshot; the image itself never touches the database, so sending
// a sticker costs the same DB space as a short text message.

export interface ChatSticker {
  slug: string
  name: string
  source: number
}

/** What a send payload carries (no image data). */
export interface ChatStickerRef {
  slug: string
  name: string
}

export const CHAT_STICKERS: ChatSticker[] = [
  { slug: 'eda-mone', name: 'EDA MONE!', source: require('../../assets/stickers/eda-mone.webp') },
  { slug: 'mood-poyi', name: 'MOOD POYI', source: require('../../assets/stickers/mood-poyi.webp') },
  { slug: 'sheri-enna', name: 'SHERI ENNA…', source: require('../../assets/stickers/sheri-enna.webp') },
  {
    slug: 'aaradukayaanu',
    name: 'AARADUKAYAANU!',
    source: require('../../assets/stickers/aaradukayaanu.webp'),
  },
  { slug: 'fdfs', name: 'FDFS!', source: require('../../assets/stickers/fdfs.webp') },
  { slug: 'pani-paali', name: 'PANI PAALI', source: require('../../assets/stickers/pani-paali.webp') },
  { slug: 'sense-venam', name: 'SENSE VENAM!', source: require('../../assets/stickers/sense-venam.webp') },
  { slug: 'on-my-list', name: 'ON MY LIST…', source: require('../../assets/stickers/on-my-list.webp') },
  {
    slug: 'emotional-damage',
    name: 'EMOTIONAL DAMAGE',
    source: require('../../assets/stickers/emotional-damage.webp'),
  },
  { slug: 'peak-fiction', name: 'PEAK FICTION', source: require('../../assets/stickers/peak-fiction.webp') },
  { slug: 'hear-me-out', name: 'HEAR ME OUT', source: require('../../assets/stickers/hear-me-out.webp') },
  {
    slug: 'absolute-cinema',
    name: 'ABSOLUTE CINEMA',
    source: require('../../assets/stickers/absolute-cinema.webp'),
  },
  { slug: 'its-so-over', name: "IT'S SO OVER", source: require('../../assets/stickers/its-so-over.webp') },
  { slug: 'let-them-cook', name: 'LET THEM COOK', source: require('../../assets/stickers/let-them-cook.webp') },
  { slug: 'certified-mid', name: 'CERTIFIED MID', source: require('../../assets/stickers/certified-mid.webp') },
  { slug: 'one-more-ep', name: 'ONE MORE EP', source: require('../../assets/stickers/one-more-ep.webp') },
  { slug: 'catch-up', name: 'CATCH UP!', source: require('../../assets/stickers/catch-up.webp') },
  { slug: 'wait-what', name: 'WAIT WHAT?!', source: require('../../assets/stickers/wait-what.webp') },
]

const bySlug = new Map(CHAT_STICKERS.map((s) => [s.slug, s]))

export function getChatSticker(slug: string | null | undefined): ChatSticker | null {
  if (!slug) return null
  return bySlug.get(slug) ?? null
}
