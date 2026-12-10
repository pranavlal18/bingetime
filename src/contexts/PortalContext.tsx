import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'

interface PortalContextValue {
  mount: (key: string, node: ReactNode) => void
  unmount: (key: string) => void
  entries: Array<[string, ReactNode]>
}

const PortalContext = createContext<PortalContextValue | null>(null)

export function PortalProvider({ children }: { children: ReactNode }) {
  const mapRef = useRef<Map<string, ReactNode>>(new Map())
  const [entries, setEntries] = useState<Array<[string, ReactNode]>>([])

  const mount = useCallback((key: string, node: ReactNode) => {
    mapRef.current.set(key, node)
    setEntries(Array.from(mapRef.current.entries()))
  }, [])

  const unmount = useCallback((key: string) => {
    if (mapRef.current.delete(key)) {
      setEntries(Array.from(mapRef.current.entries()))
    }
  }, [])

  return (
    <PortalContext.Provider value={{ mount, unmount, entries }}>
      {children}
    </PortalContext.Provider>
  )
}

export function PortalHost() {
  const ctx = useContext(PortalContext)
  if (!ctx || ctx.entries.length === 0) return null

  return (
    <>
      {ctx.entries.map(([key, node]) => (
        <Fragment key={key}>{node}</Fragment>
      ))}
    </>
  )
}

/**
 * Renders children into `<PortalHost />` at the root of MainActivity so bottom
 * sheets receive native keyboard events and toasts render above them.
 */
export function Portal({ children }: { children: ReactNode }) {
  const ctx = useContext(PortalContext)
  const key = useId()

  useEffect(() => {
    if (!ctx) return
    ctx.mount(key, children)
  }, [ctx, key, children])

  useEffect(() => {
    if (!ctx) return
    return () => {
      ctx.unmount(key)
    }
  }, [ctx, key])

  return null
}
