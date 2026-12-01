import { useEffect } from 'react'

export function useDocumentTitle(title: string) {
  useEffect(() => {
    const previous = document.title
    document.title = title ? `${title} · LoveScore` : 'LoveScore'
    return () => void (document.title = previous)
  }, [title])
}
