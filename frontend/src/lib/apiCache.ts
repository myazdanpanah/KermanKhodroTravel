/** One request per key at a time.
 *
 * The app shell can mount twice on a cold load (modules arrive after the first
 * paint), and two widgets can ask for the same list on the same tick. Only the
 * first call reaches the network; the others share its promise and resolve with
 * the same response. Nothing is cached once it settles — a poll or a refresh
 * after a mutation still gets fresh data.
 */
const pending = new Map<string, Promise<unknown>>()

export function dedupeGet<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const running = pending.get(key) as Promise<T> | undefined
  if (running) return running

  const request = fetcher()
  pending.set(key, request)
  request.then(
    () => pending.delete(key),
    () => pending.delete(key)
  )
  return request
}
