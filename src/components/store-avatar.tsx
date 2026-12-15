'use client'

import { useState, type ReactNode } from 'react'

export default function StoreAvatar({ url, size, children }: {
  url?: string | null
  size: number
  children: ReactNode
}) {
  const [failed, setFailed] = useState(false)

  if (!url?.trim() || failed) return <>{children}</>

  return (
    // eslint-disable-next-line @next/next/no-img-element -- Logos cadastradas podem usar domínios diferentes.
    <img
      src={url.trim()}
      alt=""
      width={size}
      height={size}
      className="block h-full w-full bg-white object-contain"
      onError={() => setFailed(true)}
    />
  )
}
