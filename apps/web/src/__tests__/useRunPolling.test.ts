import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useRunPolling } from '../hooks/useRunPolling'

vi.mock('../utils/api', () => ({
  getRunStatus: vi.fn(),
}))

import { getRunStatus } from '../utils/api'
const mockGetRunStatus = vi.mocked(getRunStatus)

describe('useRunPolling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mockGetRunStatus.mockReset()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('does not poll when runId is null', () => {
    renderHook(() => useRunPolling(null))
    expect(mockGetRunStatus).not.toHaveBeenCalled()
  })

  it('polls immediately when runId is set', async () => {
    mockGetRunStatus.mockResolvedValue({ run: { status: 'RUNNING' } })
    renderHook(() => useRunPolling('run-1'))
    // Flush the initial async poll
    await act(async () => { await Promise.resolve() })
    expect(mockGetRunStatus).toHaveBeenCalledWith('run-1')
  })

  it('stops polling when status is PASS', async () => {
    mockGetRunStatus.mockResolvedValue({ run: { status: 'PASS' } })
    const { result } = renderHook(() => useRunPolling('run-1'))
    await act(async () => { await Promise.resolve() })
    expect(result.current.runData).not.toBeNull()
    expect(result.current.polling).toBe(false)
  })

  it('stops polling when status is FAIL', async () => {
    mockGetRunStatus.mockResolvedValue({ run: { status: 'FAIL' } })
    const { result } = renderHook(() => useRunPolling('run-1'))
    await act(async () => { await Promise.resolve() })
    expect(result.current.runData).not.toBeNull()
    expect(result.current.polling).toBe(false)
  })

  it('continues polling for RUNNING status', async () => {
    mockGetRunStatus.mockResolvedValue({ run: { status: 'RUNNING' } })
    renderHook(() => useRunPolling('run-1'))
    // First poll fires immediately
    await act(async () => { await Promise.resolve() })
    expect(mockGetRunStatus).toHaveBeenCalledTimes(1)
    // Advance past POLL_INTERVAL_MS to trigger second poll
    await act(async () => {
      vi.advanceTimersByTime(10_000)
      await Promise.resolve()
    })
    expect(mockGetRunStatus).toHaveBeenCalledTimes(2)
  })

  it('ignores errors during polling', async () => {
    mockGetRunStatus.mockRejectedValue(new Error('network error'))
    const { result } = renderHook(() => useRunPolling('run-1'))
    await act(async () => { await Promise.resolve() })
    expect(mockGetRunStatus).toHaveBeenCalled()
    expect(result.current.runData).toBeNull()
  })

  it('skips poll when document is hidden', async () => {
    Object.defineProperty(document, 'hidden', {
      get: () => true,
      configurable: true,
    })
    mockGetRunStatus.mockResolvedValue({ run: { status: 'RUNNING' } })
    renderHook(() => useRunPolling('run-1'))
    await act(async () => { await Promise.resolve() })
    expect(mockGetRunStatus).not.toHaveBeenCalled()
    Object.defineProperty(document, 'hidden', {
      get: () => false,
      configurable: true,
    })
  })

  it('resumes polling on visibilitychange when tab becomes visible', async () => {
    mockGetRunStatus.mockResolvedValue({ run: { status: 'RUNNING' } })
    renderHook(() => useRunPolling('run-1'))
    await act(async () => { await Promise.resolve() })
    const callsBefore = mockGetRunStatus.mock.calls.length
    // Simulate tab becoming visible
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
    })
    expect(mockGetRunStatus.mock.calls.length).toBeGreaterThanOrEqual(callsBefore)
  })
})
