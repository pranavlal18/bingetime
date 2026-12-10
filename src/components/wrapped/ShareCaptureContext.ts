import { createContext, useContext } from 'react'

export const ShareCaptureContext = createContext(false)

export function useIsShareCapture(): boolean {
  return useContext(ShareCaptureContext)
}
