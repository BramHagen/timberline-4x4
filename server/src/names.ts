/** The nickname as it is shown, or nothing if it cannot be one. */
export const tidy = (name: unknown): string | null => {
  if (typeof name !== 'string' || name.length > 60) return null
  const text = name.normalize('NFKC').trim().replace(/\s+/g, ' ')
  // Only letters, numbers and a few signs: no links, no invisible signs and nothing that sticks out of its line.
  return [...text].length >= 2 && [...text].length <= 16 && /^[\p{L}\p{N} ._'’-]+$/u.test(text) && plainOf(text).length > 1 ? text : null
}

/** What two names have in common that look alike. */
export const plainOf = (name: string): string => name.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '')
