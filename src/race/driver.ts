// A random per-browser key controls removal. The nickname and owner digest
// are independent. Neither allows someone to derive the other or the key.
export async function digest(value: string | ArrayBuffer) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
}

export async function driverName(key: string) {
  const id = await digest('name/' + key)
  const colors = ['Dusk', 'Mint', 'Gold', 'Blue', 'Pink', 'Red', 'Lime', 'Onyx',
    'Snow', 'Neon', 'Sky', 'Ash', 'Jade', 'Sun', 'Ice', 'Jet']
  const mascots = ['Fox', 'Hawk', 'Lynx', 'Wolf', 'Koi', 'Puma', 'Bear', 'Ram',
    'Jay', 'Cat', 'Owl', 'Seal', 'Elk', 'Moth', 'Crab', 'Bee']
  return colors[parseInt(id[0], 16)] + ' ' + mascots[parseInt(id[1], 16)] +
    ' ' + id.slice(2, 6).toUpperCase()
}
