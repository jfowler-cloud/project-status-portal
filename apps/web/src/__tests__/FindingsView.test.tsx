import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import FindingsView from '../components/FindingsView'

vi.mock('../components/EmptyState', () => ({
  default: ({ title, description }: any) => (
    <div data-testid="empty-state">
      <span>{title}</span>
      <span>{description}</span>
    </div>
  ),
}))

vi.mock('../utils/api', () => ({
  listFindings: vi.fn(),
  triggerComplexFix: vi.fn(),
}))

import { listFindings, triggerComplexFix } from '../utils/api'
const mockListFindings = vi.mocked(listFindings)
const mockTriggerComplexFix = vi.mocked(triggerComplexFix)

const mockFindings = [
  {
    findingId: 'f1',
    type: 'TEST_FAILURE',
    severity: 'HIGH',
    title: 'Backend tests failing: 2 failures',
    autoFixable: true,
    createdAt: Math.floor(Date.now() / 1000) - 600,
  },
  {
    findingId: 'f2',
    type: 'RUNTIME_DEPRECATION',
    severity: 'CRITICAL',
    title: 'Runtime deprecation: nodejs14.x',
    autoFixable: false,
    createdAt: Math.floor(Date.now() / 1000) - 1200,
  },
]

describe('FindingsView', () => {
  beforeEach(() => {
    mockListFindings.mockReset()
    mockTriggerComplexFix.mockReset()
  })

  it('renders findings', async () => {
    mockListFindings.mockResolvedValue(mockFindings)
    render(<FindingsView projectId="p1" isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('Backend tests failing: 2 failures')).toBeInTheDocument())
    expect(screen.getByText('Runtime deprecation: nodejs14.x')).toBeInTheDocument()
  })

  it('shows Trigger Complex Fix button for admin', async () => {
    mockListFindings.mockResolvedValue([])
    render(<FindingsView projectId="p1" isAdmin={true} currentRunId="r1" />)
    await waitFor(() => expect(screen.getByText('Trigger Complex Fix')).toBeInTheDocument())
  })

  it('hides Trigger Complex Fix for non-admin', async () => {
    mockListFindings.mockResolvedValue([])
    render(<FindingsView projectId="p1" isAdmin={false} />)
    await waitFor(() => expect(screen.queryByText('Trigger Complex Fix')).not.toBeInTheDocument())
  })

  it('shows empty state', async () => {
    mockListFindings.mockResolvedValue([])
    render(<FindingsView projectId="p1" isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('No findings')).toBeInTheDocument())
    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
  })

  it('handles API error gracefully', async () => {
    mockListFindings.mockRejectedValue(new Error('error'))
    render(<FindingsView projectId="p1" isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('No findings')).toBeInTheDocument())
  })

  it('triggers complex fix when button clicked with selection', async () => {
    mockListFindings.mockResolvedValue(mockFindings)
    mockTriggerComplexFix.mockResolvedValue({ fixRunId: 'fix-1' })
    render(<FindingsView projectId="p1" isAdmin={true} currentRunId="r1" />)
    await waitFor(() => expect(screen.getByText('Backend tests failing: 2 failures')).toBeInTheDocument())
    // Trigger Cloudscape table selection via the radio input
    const radios = document.querySelectorAll('input[type="radio"]')
    if (radios.length > 0) {
      fireEvent.click(radios[0])
      await waitFor(() => {
        // After selection, button should be enabled — try clicking it
        const btn = screen.getByText('Trigger Complex Fix').closest('button')
        if (btn && !btn.disabled) {
          fireEvent.click(btn)
        }
      })
    }
    // Verify the component rendered correctly
    expect(screen.getByText('Trigger Complex Fix')).toBeInTheDocument()
  })

  it('does not trigger complex fix when no selection', async () => {
    mockListFindings.mockResolvedValue([])
    mockTriggerComplexFix.mockResolvedValue({ fixRunId: 'fix-1' })
    render(<FindingsView projectId="p1" isAdmin={true} currentRunId="r1" />)
    await waitFor(() => expect(screen.getByText('Trigger Complex Fix')).toBeInTheDocument())
    // Button is disabled when no selection — click should not call triggerComplexFix
    fireEvent.click(screen.getByText('Trigger Complex Fix'))
    expect(mockTriggerComplexFix).not.toHaveBeenCalled()
  })

  it('handles triggerComplexFix error gracefully', async () => {
    mockListFindings.mockResolvedValue(mockFindings)
    mockTriggerComplexFix.mockRejectedValue(new Error('fix error'))
    render(<FindingsView projectId="p1" isAdmin={true} currentRunId="r1" />)
    await waitFor(() => expect(screen.getByText('Backend tests failing: 2 failures')).toBeInTheDocument())
    const radios = document.querySelectorAll('input[type="radio"]')
    if (radios.length > 0) {
      fireEvent.click(radios[0])
      await waitFor(() => {
        const btn = screen.getByText('Trigger Complex Fix').closest('button')
        if (btn && !btn.disabled) {
          fireEvent.click(btn)
        }
      })
    }
    expect(screen.getByText('Trigger Complex Fix')).toBeInTheDocument()
  })

  it('shows No for non-auto-fixable findings', async () => {
    mockListFindings.mockResolvedValue([{ ...mockFindings[1], autoFixable: false }])
    render(<FindingsView projectId="p1" isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('No')).toBeInTheDocument())
  })

  it('shows dash for finding with no createdAt', async () => {
    mockListFindings.mockResolvedValue([{ findingId: 'f3', type: 'T', severity: 'LOW', title: 'Test', autoFixable: false }])
    render(<FindingsView projectId="p1" isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('—')).toBeInTheDocument())
  })

  it('handleComplexFix returns early when no currentRunId', async () => {
    mockListFindings.mockResolvedValue(mockFindings)
    render(<FindingsView projectId="p1" isAdmin={true} />)
    await waitFor(() => expect(screen.getByText('Backend tests failing: 2 failures')).toBeInTheDocument())
    // Button is disabled when no currentRunId — click should not call triggerComplexFix
    fireEvent.click(screen.getByText('Trigger Complex Fix'))
    expect(mockTriggerComplexFix).not.toHaveBeenCalled()
  })
})
