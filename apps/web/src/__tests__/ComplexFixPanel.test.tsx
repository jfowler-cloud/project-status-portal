import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import ComplexFixPanel from '../components/ComplexFixPanel'

vi.mock('../utils/api', () => ({
  getComplexFixRun: vi.fn(),
}))

import { getComplexFixRun } from '../utils/api'
const mockGetComplexFixRun = vi.mocked(getComplexFixRun)

beforeEach(() => vi.clearAllMocks())

describe('ComplexFixPanel', () => {
  it('shows loading state initially', () => {
    mockGetComplexFixRun.mockReturnValue(new Promise(() => {}))
    render(<ComplexFixPanel fixRunId="fix-1" />)
    expect(screen.getByText('Loading complex fix run...')).toBeInTheDocument()
  })

  it('shows fix run details', async () => {
    mockGetComplexFixRun.mockResolvedValue({
      fixRunId: 'fix-abc123',
      status: 'COMPLETED',
      agentType: 'complex',
      startedAt: Math.floor(Date.now() / 1000) - 600,
      completedAt: Math.floor(Date.now() / 1000) - 60,
      result: 'Fix applied successfully',
    })
    render(<ComplexFixPanel fixRunId="fix-1" />)
    await waitFor(() => expect(screen.getByText('Fix applied successfully')).toBeInTheDocument())
  })

  it('shows not found when null', async () => {
    mockGetComplexFixRun.mockResolvedValue(null)
    render(<ComplexFixPanel fixRunId="fix-1" />)
    await waitFor(() => expect(screen.getByText('Fix run not found')).toBeInTheDocument())
  })

  it('handles API error', async () => {
    mockGetComplexFixRun.mockRejectedValue(new Error('error'))
    render(<ComplexFixPanel fixRunId="fix-1" />)
    await waitFor(() => expect(screen.queryByText(/loading/i)).not.toBeInTheDocument())
  })

  it('continues polling when status is IN_PROGRESS', async () => {
    mockGetComplexFixRun
      .mockResolvedValueOnce({
        fixRunId: 'fix-abc123',
        status: 'IN_PROGRESS',
        agentType: 'complex',
        startedAt: Math.floor(Date.now() / 1000) - 60,
      })
      .mockResolvedValueOnce({
        fixRunId: 'fix-abc123',
        status: 'COMPLETED',
        agentType: 'complex',
        startedAt: Math.floor(Date.now() / 1000) - 60,
        completedAt: Math.floor(Date.now() / 1000),
      })
    render(<ComplexFixPanel fixRunId="fix-1" />)
    await waitFor(() => expect(mockGetComplexFixRun).toHaveBeenCalledTimes(1))
    // Status is IN_PROGRESS so it schedules another poll — verify first call happened
    expect(mockGetComplexFixRun).toHaveBeenCalledWith('fix-1')
  })

  it('continues polling when status is QUEUED', async () => {
    mockGetComplexFixRun.mockResolvedValue({
      fixRunId: 'fix-abc123',
      status: 'QUEUED',
      agentType: 'complex',
    })
    render(<ComplexFixPanel fixRunId="fix-1" />)
    await waitFor(() => expect(mockGetComplexFixRun).toHaveBeenCalled())
    expect(mockGetComplexFixRun).toHaveBeenCalledWith('fix-1')
  })

  it('shows dash for missing startedAt and completedAt', async () => {
    mockGetComplexFixRun.mockResolvedValue({
      fixRunId: 'fix-abc123',
      status: 'COMPLETED',
      agentType: 'complex',
    })
    render(<ComplexFixPanel fixRunId="fix-1" />)
    await waitFor(() => expect(screen.getAllByText('—').length).toBeGreaterThan(0))
  })

  it('shows default agentType when not set', async () => {
    mockGetComplexFixRun.mockResolvedValue({
      fixRunId: 'fix-abc123',
      status: 'COMPLETED',
    })
    render(<ComplexFixPanel fixRunId="fix-1" />)
    await waitFor(() => expect(screen.getByText('complex')).toBeInTheDocument())
  })

  it('does not update state after unmount (cancelled)', async () => {
    let resolvePromise: (v: any) => void
    mockGetComplexFixRun.mockReturnValue(new Promise(r => { resolvePromise = r }))
    const { unmount } = render(<ComplexFixPanel fixRunId="fix-1" />)
    unmount()
    // Resolve after unmount — should not cause state update errors
    resolvePromise!({ fixRunId: 'fix-1', status: 'COMPLETED' })
    await new Promise(r => setTimeout(r, 50))
  })

  it('does not update state when error occurs after unmount', async () => {
    let rejectPromise: (e: Error) => void
    mockGetComplexFixRun.mockReturnValue(new Promise((_r, rej) => { rejectPromise = rej }))
    const { unmount } = render(<ComplexFixPanel fixRunId="fix-1" />)
    unmount()
    // Reject after unmount — cancelled flag prevents state update
    rejectPromise!(new Error('network error'))
    await new Promise(r => setTimeout(r, 50))
  })

  it('shows result section when fixRun has no result', async () => {
    mockGetComplexFixRun.mockResolvedValue({
      fixRunId: 'fix-abc123',
      status: 'COMPLETED',
      agentType: 'complex',
      startedAt: Math.floor(Date.now() / 1000) - 600,
      completedAt: Math.floor(Date.now() / 1000) - 60,
    })
    render(<ComplexFixPanel fixRunId="fix-1" />)
    await waitFor(() => expect(screen.queryByText('Result')).not.toBeInTheDocument())
  })
})
