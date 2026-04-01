import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

vi.mock('../utils/api', () => ({
  listFindings: vi.fn().mockResolvedValue([]),
  listTestRuns: vi.fn().mockResolvedValue([]),
}))

vi.mock('../utils/formatters', async () => {
  const actual = await vi.importActual('../utils/formatters')
  return actual
})

import ProjectDetail from '../components/ProjectDetail'
import type { Project } from '../types'

const mockProject: Project = {
  projectId: 'idea-fairy',
  name: 'Idea Fairy',
  githubRepo: 'owner/idea-fairy',
  branch: 'main',
  priority: 'high',
  lastRunStatus: 'PASS',
  lastCoverage: 95.0,
  lastRunAt: Math.floor(Date.now() / 1000) - 3600,
  highlyUtilized: true,
  lastRunId: 'run-abc123',
}

beforeEach(() => vi.clearAllMocks())

describe('ProjectDetail', () => {
  it('renders overview tab with project details', async () => {
    render(<ProjectDetail project={mockProject} isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('idea-fairy')).toBeInTheDocument())
    expect(screen.getByText('owner/idea-fairy')).toBeInTheDocument()
    expect(screen.getByText('main')).toBeInTheDocument()
    expect(screen.getByText('high')).toBeInTheDocument()
    expect(screen.getByText('Pass')).toBeInTheDocument()
    expect(screen.getByText('95.0%')).toBeInTheDocument()
    expect(screen.getByText('Yes')).toBeInTheDocument()
  })

  it('renders tabs: Overview, Findings, Run History', async () => {
    render(<ProjectDetail project={mockProject} isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('Overview')).toBeInTheDocument())
    expect(screen.getByText('Findings')).toBeInTheDocument()
    expect(screen.getByText('Run History')).toBeInTheDocument()
  })

  it('shows N/A coverage when null', async () => {
    render(<ProjectDetail project={{ ...mockProject, lastCoverage: null }} isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('N/A')).toBeInTheDocument())
  })

  it('shows dash for lastRunAt when missing', async () => {
    render(<ProjectDetail project={{ ...mockProject, lastRunAt: undefined }} isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('—')).toBeInTheDocument())
  })

  it('shows No for highlyUtilized false', async () => {
    render(<ProjectDetail project={{ ...mockProject, highlyUtilized: false }} isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('No')).toBeInTheDocument())
  })

  it('defaults branch to main when not set', async () => {
    render(<ProjectDetail project={{ ...mockProject, branch: undefined }} isAdmin={false} />)
    await waitFor(() => expect(screen.getAllByText('main').length).toBeGreaterThan(0))
  })

  it('shows UNKNOWN status when lastRunStatus not set', async () => {
    render(<ProjectDetail project={{ ...mockProject, lastRunStatus: undefined }} isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('UNKNOWN')).toBeInTheDocument())
  })

  it('defaults priority to medium when not set', async () => {
    render(<ProjectDetail project={{ ...mockProject, priority: undefined }} isAdmin={false} />)
    await waitFor(() => expect(screen.getByText('medium')).toBeInTheDocument())
  })
})
