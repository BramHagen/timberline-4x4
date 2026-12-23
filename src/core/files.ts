/** Files that were asked for early. Each one is handed out once, so it does not stay in memory. */
const early = new Map<string, Promise<Blob>>()

const get = async (path: string, priority: RequestPriority): Promise<Blob> => {
  const res = await fetch(import.meta.env.BASE_URL + path, { priority })
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`)
  return res.blob()
}

/** Starts downloads before the code that uses them has arrived. That code itself goes first. */
export const fetchEarly = (paths: string[]) => {
  for (const path of paths) {
    const p = get(path, 'low')
    // An error shows up where the file is used.
    p.catch(() => {})
    early.set(path, p)
  }
}

export const file = (path: string): Promise<Blob> => {
  const found = early.get(path)
  early.delete(path)
  // One more try if the early download went wrong.
  return found ? found.catch(() => get(path, 'high')) : get(path, 'high')
}
