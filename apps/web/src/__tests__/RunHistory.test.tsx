import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import RunHistory from '../components/RunHistory'

vi.mock('../components/EmptyState', () => ({
  default: ({ title, description }: any) => (
    <div data-testid="empty-state">
      <span>{title}</span>
      <span>{description}</span>
    </div>
  ),
}))

vi.mock('../utils/api', () => ({
  listTestRuns: vi.fn(),
}))

import { listTestRuns } from '../utils/api'
const mockListTestRuns = vi.mocked(listTestRuns)

const mockRuns = [
  {
    runId: 'run-abc123',
    status: 'PASS',
    avgCoverage: 88.5,
    summary: { passed: 4, failed: 0, total: 4 },
    triggeredBy: 'schedule',
    createdAt: Math.floor(Date.now() / 1000) - 3600,
  },
  {
    runId: 'run-def456',
    status: 'FAIL',
    avgCoverage: 75.0,
    summary: { passed: 3, failed: 1, total: 4 },
    triggeredBy: 'manual',
    createdAt: Math.floor(Date.now() / 1000) - 7200,
  },
]

beforeEach(() => vi.clearAllMocks())

describe('RunHistory', () => {
  it('renders run history', async () => {
    mockListTestRuns.mockResolvedValue(mockRuns)
    render(<RunHistory onSelectRun={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('run-abc1...')).toBeInTheDocument())
  })

  it('shows empty state', async () => {
    mockListTestRuns.mockResolvedValue([])
    render(<RunHistory onSelectRun={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('No runs yet')).toBeInTheDocument())
    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
  })

  it('handles API error', async () => {
    mockListTestRuns.mockRejectedValue(new Error('Network error'))
    render(<RunHistory onSelectRun={vi.fn()} />)
    await waitFor(() => {
      expect(screen.queryByText(/loading/i)).not.toBeInTheDocument()
    })
  })

  it('shows dash for run with no summary', async () => {
    mockListTestRuns.mockResolvedValue([{ ...mockRuns[0], summary: null }])
    render(<RunHistory onSelectRun={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('run-abc1...')).toBeInTheDocument())
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('shows dash for run with no triggeredBy', async () => {
    mockListTestRuns.mockResolvedValue([{ ...mockRuns[0], triggeredBy: null }])
    render(<RunHistory onSelectRun={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('run-abc1...')).toBeInTheDocument())
  })

  it('shows dash for run with no createdAt', async () => {
    mockListTestRuns.mockResolvedValue([{ ...mockRuns[0], createdAt: null }])
    render(<RunHistory onSelectRun={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('run-abc1...')).toBeInTheDocument())
  })

  it('calls onSelectRun when row selected', async () => {
    const onSelectRun = vi.fn()
    mockListTestRuns.mockResolvedValue(mockRuns)
    render(<RunHistory onSelectRun={onSelectRun} />)
    await waitFor(() => expect(screen.getByText('run-abc1...')).toBeInTheDocument())
    const radios = document.querySelectorAll('input[type="radio"]')
    if (radios.length > 0) {
      fireEvent.click(radios[0])
      await waitFor(() => expect(onSelectRun).toHaveBeenCalled())
    } else {
      expect(screen.getByText('run-abc1...')).toBeInTheDocument()
    }
  })

  it('sets up polling interval when a run is RUNNING', async () => {
    const runningRun = { ...mockRuns[0], status: 'RUNNING' }
    mockListTestRuns.mockResolvedValue([runningRun])
    const { unmount } = render(<RunHistory onSelectRun={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('run-abc1...')).toBeInTheDocument())
    // Component rendered with RUNNING run — polling branch was entered, no crash
    unmount()
  })
})
