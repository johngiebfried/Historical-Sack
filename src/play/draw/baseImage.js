/**
 * The instructor's base map, when map.json names one. The image lives in
 * src/data/ beside map.json and is bundled with the site, so it works offline.
 */
const files = import.meta.glob('../../data/*.{png,jpg,jpeg,webp}', { eager: true, query: '?url', import: 'default' })

export function baseImageUrl(map) {
  return map.image?.src ? files[`../../data/${map.image.src}`] ?? null : null
}

/** Start loading the base image; `onLoad` runs when it can be drawn. Returns the image, or null if the map has none. */
export function loadBaseImage(map, onLoad) {
  const url = baseImageUrl(map)
  if (!url) return null
  const img = new Image()
  img.decoding = 'async'
  img.onload = () => onLoad?.(img)
  img.src = url
  return img
}
