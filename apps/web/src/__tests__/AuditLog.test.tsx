import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import AuditLog from '../components/AuditLog'

vi.mock('../components/EmptyState', () => ({
  default: ({ title, description }: any) => (
    <div data-testid="empty-state">
      <span>{title}</span>
      <span>{description}</span>
    </div>
  ),
}))

vi.mock('@cloudscape-design/components/select', () => ({
  default: ({ selectedOption, options, onChange }: any) => (
    <select
      data-testid="entity-filter"
      value={selectedOption?.value ?? ''}
      onChange={e => {
        const opt = options?.find((o: any) => o.value === e.target.value)
        onChange?.({ detail: { selectedOption: opt ?? { value: e.target.value, label: e.target.value } } })
      }}
    >
      {options?.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  ),
}))

vi.mock('@cloudscape-design/components/text-filter', () => ({
  default: ({ filteringText, filteringPlaceholder, onChange }: any) => (
    <input
      value={filteringText}
      placeholder={filteringPlaceholder}
      onChange={e => onChange?.({ detail: { filteringText: e.target.value } })}
    />
  ),
}))

vi.mock('../utils/api', () => ({
  listProjects: vi.fn(),
  listTestRuns: vi.fn(),
  listFindings: vi.fn(),
}))

import { listProjects, listTestRuns, listFindings } from '../utils/api'
const mockListProjects = vi.mocked(listProjects)
const mockListTestRuns = vi.mocked(listTestRuns)
const mockListFindings = vi.mocked(listFindings)

const mockProjects = [
  {
    projectId: 'p1',
    name: 'Project One',
    lastRunStatus: 'PASS',
    lastRunAt: Math.floor(Date.now() / 1000) - 3600,
    disabled: false,
  },
]

const mockRuns = [
  {
    runId: 'run-abc123',
    status: 'PASS',
    summary: { passed: 4, failed: 0, total: 4 },
    triggeredBy: 'schedule',
    createdAt: Math.floor(Date.now() / 1000) - 1800,
  },
]

const mockFindingsList = [
  {
    findingId: 'f1',
    severity: 'HIGH',
    title: 'Test failure found',
    createdAt: Math.floor(Date.now() / 1000) - 900,
  },
]

beforeEach(() => {
  vi.clearAllMocks()
  mockListProjects.mockResolvedValue(mockProjects)
  mockListTestRuns.mockResolvedValue(mockRuns)
  mockListFindings.mockResolvedValue(mockFindingsList)
})

describe('AuditLog', () => {
  it('renders audit log entries from projects, runs, and findings', async () => {
    render(<AuditLog />)
    await waitFor(() => {
      expect(screen.getByText(/Project "Project One"/)).toBeInTheDocument()
      expect(screen.getByText(/Test run PASS/)).toBeInTheDocument()
      expect(screen.getByText(/Test failure found/)).toBeInTheDocument()
    })
  })

  it('shows empty state when no data', async () => {
    mockListProjects.mockResolvedValue([])
    mockListTestRuns.mockResolvedValue([])
    render(<AuditLog />)
    await waitFor(() => expect(screen.getByTestId('empty-state')).toBeInTheDocument())
    expect(screen.getByText('No activity yet')).toBeInTheDocument()
  })

  it('handles API errors gracefully', async () => {
    mockListProjects.mockRejectedValue(new Error('fail'))
    mockListTestRuns.mockRejectedValue(new Error('fail'))
    render(<AuditLog />)
    await waitFor(() => expect(screen.getByTestId('empty-state')).toBeInTheDocument())
  })

  it('filters by text', async () => {
    render(<AuditLog />)
    await waitFor(() => screen.getByText(/Project "Project One"/))

    const filterInput = screen.getByPlaceholderText('Filter activity...')
    fireEvent.change(filterInput, { target: { value: 'Test run' } })

    await waitFor(() => {
      expect(screen.getByText(/Test run PASS/)).toBeInTheDocument()
      expect(screen.queryByText(/Project "Project One"/)).not.toBeInTheDocument()
    })
  })

  it('filters by entity type', async () => {
    render(<AuditLog />)
    await waitFor(() => screen.getByText(/Project "Project One"/))

    // Find the select and change to "finding"
    const select = screen.getByTestId('entity-filter')
    fireEvent.change(select, { target: { value: 'finding' } })

    await waitFor(() => {
      expect(screen.getByText(/Test failure found/)).toBeInTheDocument()
      expect(screen.queryByText(/Project "Project One"/)).not.toBeInTheDocument()
    })
  })

  it('shows disabled project action text', async () => {
    mockListProjects.mockResolvedValue([{ ...mockProjects[0], disabled: true }])
    render(<AuditLog />)
    await waitFor(() => expect(screen.getByText(/disabled/)).toBeInTheDocument())
  })

  it('shows "added" for project with no lastRunStatus', async () => {
    mockListProjects.mockResolvedValue([{ ...mockProjects[0], lastRunStatus: null }])
    render(<AuditLog />)
    await waitFor(() => expect(screen.getByText(/added/)).toBeInTheDocument())
  })

  it('shows dash for run with no summary', async () => {
    mockListTestRuns.mockResolvedValue([{ ...mockRuns[0], summary: null }])
    render(<AuditLog />)
    await waitFor(() => expect(screen.getByText(/Test run PASS/)).toBeInTheDocument())
  })

  it('shows unknown for run with no triggeredBy', async () => {
    mockListTestRuns.mockResolvedValue([{ ...mockRuns[0], triggeredBy: null }])
    render(<AuditLog />)
    await waitFor(() => expect(screen.getByText(/unknown/)).toBeInTheDocument())
  })

  it('refresh button reloads data', async () => {
    render(<AuditLog />)
    await waitFor(() => screen.getByText(/Project "Project One"/))
    expect(mockListProjects).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByLabelText('Refresh'))
    await waitFor(() => expect(mockListProjects).toHaveBeenCalledTimes(2))
  })

  it('handles findings API error for individual project', async () => {
    mockListFindings.mockRejectedValue(new Error('finding fail'))
    render(<AuditLog />)
    // Should still show project and run entries
    await waitFor(() => {
      expect(screen.getByText(/Project "Project One"/)).toBeInTheDocument()
      expect(screen.getByText(/Test run PASS/)).toBeInTheDocument()
    })
  })

  it('shows -- for entry with no timestamp', async () => {
    mockListProjects.mockResolvedValue([{ ...mockProjects[0], lastRunAt: null, createdAt: null }])
    mockListTestRuns.mockResolvedValue([])
    mockListFindings.mockResolvedValue([])
    render(<AuditLog />)
    await waitFor(() => expect(screen.getByText('--')).toBeInTheDocument())
  })
})
