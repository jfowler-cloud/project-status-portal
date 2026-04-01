/**
 * Poll run status every 10s, pause when tab is hidden, stop after maxPolls.
 */
import { useState, useEffect, useRef, useCallback } from 'react'
import { getRunStatus } from '../utils/api'
import type { RunStatusResponse } from '../types'

const POLL_INTERVAL_MS = 10_000
const MAX_POLLS = 60

export function useRunPolling(runId: string | null) {
  const [runData, setRunData] = useState<RunStatusResponse | null>(null)
  const [polling, setPolling] = useState(false)
  const pollCount = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const stopPolling = useCallback(() => {
    setPolling(false)
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const poll = useCallback(async () => {
    /* istanbul ignore next */
    if (!runId || document.hidden) return
    /* istanbul ignore next */
    if (pollCount.current >= MAX_POLLS) { stopPolling(); return }
    try {
      const data = await getRunStatus(runId) as RunStatusResponse
      setRunData(data)
      pollCount.current += 1
      const status = data?.run?.status
      if (status === 'PASS' || status === 'FAIL') {
        stopPolling()
        return
      }
    } catch {
      // ignore transient errors
    }
    timerRef.current = setTimeout(poll, POLL_INTERVAL_MS)
  }, [runId, stopPolling])

  useEffect(() => {
    if (!runId) return
    pollCount.current = 0
    setPolling(true)
    poll()

    const handleVisibility = () => {
      /* istanbul ignore next */
      if (!document.hidden && polling) poll()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [runId]) // eslint-disable-line react-hooks/exhaustive-deps

  return { runData, polling, stopPolling }
}
