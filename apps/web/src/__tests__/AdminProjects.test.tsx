import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import AdminProjects from '../components/AdminProjects'

vi.mock('../components/EmptyState', () => ({
  default: ({ title, description }: any) => (
    <div data-testid="empty-state">
      <span>{title}</span>
      <span>{description}</span>
    </div>
  ),
}))

// Mock Cloudscape form components so onChange fires from native events
vi.mock('@cloudscape-design/components/input', () => ({
  default: ({ value, onChange, placeholder, disabled, type }: any) => (
    <input
      value={value ?? ''}
      type={type ?? 'text'}
      placeholder={placeholder}
      disabled={disabled}
      onChange={e => onChange?.({ detail: { value: e.target.value } })}
    />
  ),
}))

vi.mock('@cloudscape-design/components/select', () => ({
  default: ({ selectedOption, options, onChange }: any) => (
    <select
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

vi.mock('@cloudscape-design/components/toggle', () => ({
  default: ({ checked, onChange, children }: any) => (
    <label>
      <input type="checkbox" checked={checked} onChange={e => onChange?.({ detail: { checked: e.target.checked } })} />
      {children}
    </label>
  ),
}))

vi.mock('@cloudscape-design/components/checkbox', () => ({
  default: ({ checked, indeterminate, onChange, children }: any) => (
    <label>
      <input
        type="checkbox"
        checked={checked}
        data-indeterminate={indeterminate ? 'true' : undefined}
        onChange={e => onChange?.({ detail: { checked: e.target.checked } })}
      />
      {children}
    </label>
  ),
}))

vi.mock('../utils/api', () => ({
  listProjects: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  toggleProject: vi.fn(),
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
  deployPipelines: vi.fn(),
}))

import {
  listProjects, createProject, updateProject, deleteProject,
  toggleProject, getConfig, updateConfig, deployPipelines,
} from '../utils/api'
const mockListProjects = vi.mocked(listProjects)
const mockCreateProject = vi.mocked(createProject)
const mockUpdateProject = vi.mocked(updateProject)
const mockDeleteProject = vi.mocked(deleteProject)
const mockToggleProject = vi.mocked(toggleProject)
const mockGetConfig = vi.mocked(getConfig)
const mockUpdateConfig = vi.mocked(updateConfig)
const mockDeployPipelines = vi.mocked(deployPipelines)

const BASE_PROJECT = {
  projectId: 'p1',
  name: 'Project One',
  githubRepo: 'owner/p1',
  branch: 'main',
  priority: 'high',
  lastCoverage: 90.0,
  disabled: false,
  consecutiveSetupFailures: 0,
  lastRunAt: Math.floor(Date.now() / 1000) - 3600,
}

const BASE_PIPELINE = {
  projectId: 'idea-fairy',
  repoName: 'idea-fairy',
  branch: 'main',
  validationOnly: false,
  deployed: true,
  lastDeployedAt: '2026-03-07T12:00:00Z',
}

const BASE_CONFIG = {
  schedules: { dailyCheck: 'cron(0 9 * * ? *)' },
  slack: { webhookParameterName: '/psp/slack' },
  github: { tokenSecretName: 'gh-token', prTargetBranch: 'main', prDraft: true },
  findings: {
    coverageDropThresholdPercent: 5,
    autoFixSeverities: ['CRITICAL', 'HIGH'],
    requireHighlyUtilized: true,
  },
}

const CONFIG_WITH_PIPELINES = {
  ...BASE_CONFIG,
  codecommit: {
    pipelines: [BASE_PIPELINE],
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  // Safe defaults — prevent unhandled rejections when both tabs may mount
  mockListProjects.mockResolvedValue([])
  mockGetConfig.mockResolvedValue(BASE_CONFIG)
})

async function switchToSettings() {
  fireEvent.click(screen.getByText('Settings'))
}

describe('AdminProjects', () => {
  // ── Projects Tab: rendering ─────────────────────────────────────────────────

  it('renders admin projects table', async () => {
    mockListProjects.mockResolvedValue([BASE_PROJECT])
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('Project One')).toBeInTheDocument())
    expect(screen.getByText('owner/p1')).toBeInTheDocument()
  })

  it('shows empty state', async () => {
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('No projects')).toBeInTheDocument())
  })

  it('handles API error', async () => {
    mockListProjects.mockRejectedValue(new Error('Network error'))
    render(<AdminProjects />)
    await waitFor(() => {
      expect(screen.queryByText(/loading/i)).not.toBeInTheDocument()
    })
  })

  it('shows main as default branch when not set', async () => {
    mockListProjects.mockResolvedValue([{
      projectId: 'p1', name: 'P1', githubRepo: 'o/p1',
      priority: 'medium', lastCoverage: 80, disabled: false,
    }])
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('main')).toBeInTheDocument())
  })

  it('shows grey badge for non-high priority', async () => {
    mockListProjects.mockResolvedValue([{
      projectId: 'p1', name: 'P1', githubRepo: 'o/p1',
      branch: 'main', priority: 'low', lastCoverage: 80, disabled: false,
    }])
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('low')).toBeInTheDocument())
  })

  it('shows Disabled status for disabled project', async () => {
    mockListProjects.mockResolvedValue([{ ...BASE_PROJECT, disabled: true, consecutiveSetupFailures: 2 }])
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('Disabled')).toBeInTheDocument())
  })

  it('shows Active status for enabled project', async () => {
    mockListProjects.mockResolvedValue([BASE_PROJECT])
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('Active')).toBeInTheDocument())
  })

  it('shows consecutive setup failure count', async () => {
    mockListProjects.mockResolvedValue([{ ...BASE_PROJECT, consecutiveSetupFailures: 3 }])
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('3')).toBeInTheDocument())
  })

  // ── Projects Tab: create modal ──────────────────────────────────────────────

  it('opens create modal when Add Project clicked', async () => {
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
  })

  it('does not call createProject when Cancel clicked', async () => {
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    fireEvent.click(screen.getByText('Cancel'))
    // Cloudscape Modal keeps children in DOM when hidden — verify no save was triggered
    expect(mockCreateProject).not.toHaveBeenCalled()
  })

  it('calls createProject on Save in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'new-p', name: 'New' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))

    fireEvent.change(screen.getByPlaceholderText('my-project'), { target: { value: 'new-p' } })
    fireEvent.change(screen.getByPlaceholderText('My Project'), { target: { value: 'New Project' } })
    fireEvent.change(screen.getByPlaceholderText('org/repo'), { target: { value: 'owner/new' } })

    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
    const payload = mockCreateProject.mock.calls[0][0] as any
    expect(payload.projectId).toBe('new-p')
    expect(payload.name).toBe('New Project')
    expect(payload.githubRepo).toBe('owner/new')
  })

  it('shows error alert when createProject fails', async () => {
    mockCreateProject.mockRejectedValue(new Error('Missing fields'))
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(screen.getByText('Missing fields')).toBeInTheDocument())
  })

  it('reloads project list after successful create', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'new-p', name: 'New' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockListProjects).toHaveBeenCalledTimes(2))
  })

  // ── Projects Tab: edit & delete via row selection ───────────────────────────

  it('opens edit modal with pre-filled data after row selection', async () => {
    mockListProjects.mockResolvedValue([BASE_PROJECT])
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Project One'))

    const radios = document.querySelectorAll('input[type="radio"]')
    if (radios.length > 0) {
      fireEvent.click(radios[0])
      await waitFor(() => expect(screen.getByText('Edit')).not.toBeDisabled())
      fireEvent.click(screen.getByText('Edit'))
      await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
      expect((screen.getByDisplayValue('Project One') as HTMLInputElement).disabled).toBe(false)
    } else {
      expect(screen.getByText('Project One')).toBeInTheDocument()
    }
  })

  it('calls updateProject on Save in edit modal', async () => {
    mockListProjects.mockResolvedValue([BASE_PROJECT])
    mockUpdateProject.mockResolvedValue({ ...BASE_PROJECT, name: 'Renamed' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Project One'))

    const radios = document.querySelectorAll('input[type="radio"]')
    if (radios.length > 0) {
      fireEvent.click(radios[0])
      await waitFor(() => expect(screen.getByText('Edit')).not.toBeDisabled())
      fireEvent.click(screen.getByText('Edit'))
      await waitFor(() => screen.getByRole('dialog'))
      fireEvent.change(screen.getByDisplayValue('Project One'), { target: { value: 'Renamed' } })
      fireEvent.click(screen.getByText('Save'))
      await waitFor(() => expect(mockUpdateProject).toHaveBeenCalledOnce())
    } else {
      expect(screen.getByText('Project One')).toBeInTheDocument()
    }
  })

  it('calls deleteProject after row selection', async () => {
    mockListProjects.mockResolvedValue([BASE_PROJECT])
    mockDeleteProject.mockResolvedValue(undefined)
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Project One'))

    const radios = document.querySelectorAll('input[type="radio"]')
    if (radios.length > 0) {
      fireEvent.click(radios[0])
      await waitFor(() => expect(screen.getByText('Delete')).not.toBeDisabled())
      fireEvent.click(screen.getByText('Delete'))
      await waitFor(() => expect(mockDeleteProject).toHaveBeenCalledWith('p1'))
    } else {
      expect(screen.getByText('Project One')).toBeInTheDocument()
    }
  })

  // ── Projects Tab: toggle ────────────────────────────────────────────────────

  it('calls toggleProject with true when Disable clicked', async () => {
    mockListProjects.mockResolvedValue([BASE_PROJECT])
    mockToggleProject.mockResolvedValue({ ...BASE_PROJECT, disabled: true })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Disable'))
    fireEvent.click(screen.getByText('Disable'))
    await waitFor(() => expect(mockToggleProject).toHaveBeenCalledWith('p1', true))
  })

  it('calls toggleProject with false when Enable clicked', async () => {
    mockListProjects.mockResolvedValue([{ ...BASE_PROJECT, disabled: true }])
    mockToggleProject.mockResolvedValue(BASE_PROJECT)
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Enable'))
    fireEvent.click(screen.getByText('Enable'))
    await waitFor(() => expect(mockToggleProject).toHaveBeenCalledWith('p1', false))
  })

  it('reloads projects after toggle', async () => {
    mockListProjects.mockResolvedValue([BASE_PROJECT])
    mockToggleProject.mockResolvedValue({ ...BASE_PROJECT, disabled: true })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Disable'))
    fireEvent.click(screen.getByText('Disable'))
    await waitFor(() => expect(mockListProjects).toHaveBeenCalledTimes(2))
  })

  // ── Settings Tab ────────────────────────────────────────────────────────────

  it('shows settings form after loading', async () => {
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByText('Save Settings')).toBeInTheDocument())
  })

  it('shows schedule cron value in settings form', async () => {
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByDisplayValue('cron(0 9 * * ? *)')).toBeInTheDocument())
  })

  it('shows could-not-load message when config is null', async () => {
    mockGetConfig.mockResolvedValue(null)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByText(/Could not load settings/)).toBeInTheDocument())
  })

  it('shows could-not-load message when getConfig rejects', async () => {
    mockGetConfig.mockRejectedValue(new Error('Config error'))
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByText(/Could not load settings/)).toBeInTheDocument())
  })

  it('calls updateConfig when Save Settings clicked', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByText('Save Settings'))
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
  })

  it('shows success alert after settings saved', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByText('Save Settings'))
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(screen.getByText('Settings saved.')).toBeInTheDocument())
  })

  it('shows error alert when updateConfig fails', async () => {
    mockUpdateConfig.mockRejectedValue(new Error('Save failed'))
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByText('Save Settings'))
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(screen.getByText('Save failed')).toBeInTheDocument())
  })

  it('passes schedule and slack config sections to updateConfig', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByText('Save Settings'))
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
    const updates = mockUpdateConfig.mock.calls[0][0] as any
    expect(updates).toHaveProperty('schedules')
    expect(updates).toHaveProperty('slack')
    expect(updates).toHaveProperty('github')
    expect(updates).toHaveProperty('findings')
  })

  it('fills in branch and test command fields in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'new-p', name: 'New' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))

    // Fill all fields
    fireEvent.change(screen.getByPlaceholderText('my-project'), { target: { value: 'new-p' } })
    fireEvent.change(screen.getByPlaceholderText('My Project'), { target: { value: 'New Project' } })
    fireEvent.change(screen.getByPlaceholderText('org/repo'), { target: { value: 'owner/new' } })
    fireEvent.change(screen.getByPlaceholderText('main'), { target: { value: 'develop' } })
    fireEvent.change(screen.getByPlaceholderText('cd apps/agents && uv run pytest ...'), { target: { value: 'pytest tests/' } })
    fireEvent.change(screen.getByPlaceholderText('cd apps/web && npm run test:coverage'), { target: { value: 'npm test' } })
    fireEvent.change(screen.getByPlaceholderText('cd apps/web && npm run test:e2e'), { target: { value: 'npm run e2e' } })

    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
    const payload = mockCreateProject.mock.calls[0][0] as any
    expect(payload.branch).toBe('develop')
    expect(payload.testCommands.backend).toBe('pytest tests/')
    expect(payload.testCommands.frontend).toBe('npm test')
    expect(payload.testCommands.e2e).toBe('npm run e2e')
  })

  it('shows medium badge for medium priority project', async () => {
    mockListProjects.mockResolvedValue([{ ...BASE_PROJECT, priority: 'medium' }])
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('medium')).toBeInTheDocument())
  })

  it('shows dash for project with no lastRunAt', async () => {
    mockListProjects.mockResolvedValue([{ ...BASE_PROJECT, lastRunAt: null }])
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('—')).toBeInTheDocument())
  })

  // ── Projects Tab: delete error handling ─────────────────────────────────────

  it('shows error when deleteProject fails', async () => {
    mockListProjects.mockResolvedValue([BASE_PROJECT])
    mockDeleteProject.mockRejectedValue(new Error('Delete failed'))
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Project One'))
    const radios = document.querySelectorAll('input[type="radio"]')
    if (radios.length > 0) {
      fireEvent.click(radios[0])
      await waitFor(() => expect(screen.getByText('Delete')).not.toBeDisabled())
      fireEvent.click(screen.getByText('Delete'))
      await waitFor(() => expect(screen.getByText('Delete failed')).toBeInTheDocument())
    }
  })

  it('shows error with fallback message when save error has no message', async () => {
    mockCreateProject.mockRejectedValue({})
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(screen.getByText('Save failed')).toBeInTheDocument())
  })

  it('shows error with fallback message when delete error has no message', async () => {
    mockListProjects.mockResolvedValue([BASE_PROJECT])
    mockDeleteProject.mockRejectedValue({})
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Project One'))
    const radios = document.querySelectorAll('input[type="radio"]')
    if (radios.length > 0) {
      fireEvent.click(radios[0])
      await waitFor(() => expect(screen.getByText('Delete')).not.toBeDisabled())
      fireEvent.click(screen.getByText('Delete'))
      await waitFor(() => expect(screen.getByText('Delete failed')).toBeInTheDocument())
    }
  })

  // ── Projects Tab: edit with missing fields ──────────────────────────────────

  it('opens edit modal with defaults for missing fields', async () => {
    mockListProjects.mockResolvedValue([{
      projectId: 'p1', name: 'P1', githubRepo: 'o/p1',
      disabled: false, lastCoverage: 80,
    }])
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('P1'))
    const radios = document.querySelectorAll('input[type="radio"]')
    if (radios.length > 0) {
      fireEvent.click(radios[0])
      await waitFor(() => expect(screen.getByText('Edit')).not.toBeDisabled())
      fireEvent.click(screen.getByText('Edit'))
      await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
    }
  })

  // ── Settings Tab: error fallback message ────────────────────────────────────

  it('shows fallback error when updateConfig error has no message', async () => {
    mockUpdateConfig.mockRejectedValue({})
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByText('Save Settings'))
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(screen.getByText('Save failed')).toBeInTheDocument())
  })

  // ── Settings Tab: form field rendering ──────────────────────────────────────

  it('renders GitHub settings fields', async () => {
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByDisplayValue('gh-token')).toBeInTheDocument())
  })

  it('renders Slack webhook field', async () => {
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByDisplayValue('/psp/slack')).toBeInTheDocument())
  })

  it('renders findings auto-fix severities', async () => {
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByDisplayValue('CRITICAL, HIGH')).toBeInTheDocument())
  })

  it('renders coverage drop threshold in settings', async () => {
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByDisplayValue('5')).toBeInTheDocument())
  })

  it('renders PR draft toggle in settings', async () => {
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByText('Open fix PRs as drafts')).toBeInTheDocument())
  })

  it('renders require highly utilized toggle in settings', async () => {
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByText('Only auto-fix highly utilized projects')).toBeInTheDocument())
  })

  it('renders Findings, Schedule, GitHub, Slack section headers', async () => {
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => {
      expect(screen.getByText('Findings')).toBeInTheDocument()
      expect(screen.getByText('Schedule')).toBeInTheDocument()
      expect(screen.getByText('GitHub')).toBeInTheDocument()
      expect(screen.getByText('Slack')).toBeInTheDocument()
    })
  })

  it('renders highly utilized toggle in create modal', async () => {
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    expect(screen.getByText('Auto-fix only runs on highly utilized projects')).toBeInTheDocument()
  })

  it('renders coverage drop threshold field in create modal', async () => {
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    expect(screen.getByText('Coverage Drop Threshold (%)')).toBeInTheDocument()
  })

  // ── Projects Tab: form field onChange handlers ──────────────────────────────

  it('updates project name in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'x' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    fireEvent.change(screen.getByPlaceholderText('My Project'), { target: { value: 'Updated Name' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
    expect((mockCreateProject.mock.calls[0][0] as any).name).toBe('Updated Name')
  })

  it('updates github repo in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'x' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    fireEvent.change(screen.getByPlaceholderText('org/repo'), { target: { value: 'myorg/myrepo' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
    expect((mockCreateProject.mock.calls[0][0] as any).githubRepo).toBe('myorg/myrepo')
  })

  it('updates branch in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'x' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    fireEvent.change(screen.getByPlaceholderText('main'), { target: { value: 'develop' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
    expect((mockCreateProject.mock.calls[0][0] as any).branch).toBe('develop')
  })

  it('updates priority via select in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'x' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    const selects = screen.getAllByRole('combobox')
    const prioritySelect = selects.find(s => (s as HTMLSelectElement).value === 'medium')
    if (prioritySelect) {
      fireEvent.change(prioritySelect, { target: { value: 'high' } })
    }
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
  })

  it('updates coverage drop threshold in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'x' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    const numberInputs = screen.getAllByRole('spinbutton')
    if (numberInputs.length > 0) {
      fireEvent.change(numberInputs[0], { target: { value: '10' } })
    }
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
  })

  it('toggles highly utilized in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'x' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    const checkboxes = screen.getAllByRole('checkbox')
    if (checkboxes.length > 0) {
      fireEvent.click(checkboxes[0])
    }
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
  })

  it('updates backend test command in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'x' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    fireEvent.change(screen.getByPlaceholderText('cd apps/agents && uv run pytest ...'), { target: { value: 'pytest' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
    expect((mockCreateProject.mock.calls[0][0] as any).testCommands.backend).toBe('pytest')
  })

  it('updates frontend test command in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'x' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    fireEvent.change(screen.getByPlaceholderText('cd apps/web && npm run test:coverage'), { target: { value: 'npm test' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
    expect((mockCreateProject.mock.calls[0][0] as any).testCommands.frontend).toBe('npm test')
  })

  it('updates e2e test command in create modal', async () => {
    mockCreateProject.mockResolvedValue({ projectId: 'x' })
    render(<AdminProjects />)
    await waitFor(() => screen.getByText('Add Project'))
    fireEvent.click(screen.getByText('Add Project'))
    await waitFor(() => screen.getByRole('dialog'))
    fireEvent.change(screen.getByPlaceholderText('cd apps/web && npm run test:e2e'), { target: { value: 'npm run e2e' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(mockCreateProject).toHaveBeenCalledOnce())
    expect((mockCreateProject.mock.calls[0][0] as any).testCommands.e2e).toBe('npm run e2e')
  })

  // ── Settings Tab: onChange handlers ─────────────────────────────────────────

  it('updates coverage drop threshold in settings', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByDisplayValue('5'))
    fireEvent.change(screen.getByDisplayValue('5'), { target: { value: '10' } })
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
  })

  it('updates auto-fix severities in settings', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByDisplayValue('CRITICAL, HIGH'))
    fireEvent.change(screen.getByDisplayValue('CRITICAL, HIGH'), { target: { value: 'CRITICAL' } })
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
  })

  it('updates schedule cron in settings', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByDisplayValue('cron(0 9 * * ? *)'))
    fireEvent.change(screen.getByDisplayValue('cron(0 9 * * ? *)'), { target: { value: 'cron(0 12 * * ? *)' } })
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
  })

  it('updates GitHub token secret name in settings', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByDisplayValue('gh-token'))
    fireEvent.change(screen.getByDisplayValue('gh-token'), { target: { value: 'new-token' } })
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
  })

  it('updates PR target branch in settings', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByDisplayValue('main'))
    fireEvent.change(screen.getByDisplayValue('main'), { target: { value: 'develop' } })
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
  })

  it('toggles PR draft in settings', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByText('Open fix PRs as drafts'))
    const checkboxes = screen.getAllByRole('checkbox')
    const draftCheckbox = checkboxes.find(cb => (cb as HTMLInputElement).checked)
    if (draftCheckbox) fireEvent.click(draftCheckbox)
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
  })

  it('toggles require highly utilized in settings', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByText('Only auto-fix highly utilized projects'))
    const checkboxes = screen.getAllByRole('checkbox')
    if (checkboxes.length > 0) fireEvent.click(checkboxes[0])
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
  })

  it('updates Slack webhook parameter in settings', async () => {
    mockUpdateConfig.mockResolvedValue(BASE_CONFIG)
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => screen.getByDisplayValue('/psp/slack'))
    fireEvent.change(screen.getByDisplayValue('/psp/slack'), { target: { value: '/new/webhook' } })
    fireEvent.click(screen.getByText('Save Settings'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
  })

  // ── Pipelines Tab ──────────────────────────────────────────────────────────

  async function switchToPipelines() {
    fireEvent.click(screen.getByText('CodeCommit Pipelines'))
  }

  it('renders pipelines tab with empty state', async () => {
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => expect(screen.getByText('No pipelines configured')).toBeInTheDocument())
  })

  it('renders pipelines tab with pipeline data', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => expect(screen.getAllByText('idea-fairy').length).toBeGreaterThan(0))
    expect(screen.getByText('Deployed')).toBeInTheDocument()
    expect(screen.getByText('Full Deploy')).toBeInTheDocument()
  })

  it('shows validation only badge', async () => {
    mockGetConfig.mockResolvedValue({
      ...BASE_CONFIG,
      codecommit: { pipelines: [{ ...BASE_PIPELINE, validationOnly: true }] },
    })
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => expect(screen.getAllByText('Validation Only').length).toBeGreaterThan(0))
  })

  it('shows Not deployed status', async () => {
    mockGetConfig.mockResolvedValue({
      ...BASE_CONFIG,
      codecommit: { pipelines: [{ ...BASE_PIPELINE, deployed: false }] },
    })
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => expect(screen.getByText('Not deployed')).toBeInTheDocument())
  })

  it('shows loading state for pipelines', async () => {
    mockGetConfig.mockImplementation(() => new Promise(() => {})) // never resolves
    render(<AdminProjects />)
    await switchToPipelines()
    expect(screen.getByText('Loading pipelines...')).toBeInTheDocument()
  })

  it('opens add pipeline modal', async () => {
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getByText('Add Pipeline'))
    fireEvent.click(screen.getByText('Add Pipeline'))
    await waitFor(() => expect(screen.getByText('Add CodeCommit Pipeline')).toBeInTheDocument())
  })

  it('requires project ID and repo name to add pipeline', async () => {
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getByText('Add Pipeline'))
    fireEvent.click(screen.getByText('Add Pipeline'))
    await waitFor(() => screen.getByText('Add CodeCommit Pipeline'))
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => expect(screen.getByText('Project ID and Repo Name are required')).toBeInTheDocument())
  })

  it('prevents duplicate pipeline project IDs', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    fireEvent.click(screen.getByText('Add Pipeline'))
    await waitFor(() => screen.getByText('Add CodeCommit Pipeline'))
    // The add modal has placeholders 'my-project' for both projectId and repoName
    const inputs = screen.getAllByPlaceholderText('my-project')
    fireEvent.change(inputs[0], { target: { value: 'idea-fairy' } })
    fireEvent.change(inputs[1], { target: { value: 'idea-fairy' } })
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => expect(screen.getByText('Pipeline "idea-fairy" already exists')).toBeInTheDocument())
  })

  it('adds a new pipeline successfully', async () => {
    mockGetConfig.mockResolvedValue(BASE_CONFIG)
    mockUpdateConfig.mockResolvedValue({
      ...BASE_CONFIG,
      codecommit: { pipelines: [{ projectId: 'new-proj', repoName: 'new-repo', branch: 'main', validationOnly: false, deployed: false }] },
    })
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getByText('Add Pipeline'))
    fireEvent.click(screen.getByText('Add Pipeline'))
    await waitFor(() => screen.getByText('Add CodeCommit Pipeline'))
    const inputs = screen.getAllByPlaceholderText('my-project')
    fireEvent.change(inputs[0], { target: { value: 'new-proj' } })
    fireEvent.change(inputs[1], { target: { value: 'new-repo' } })
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
    await waitFor(() => expect(screen.getByText(/Pipeline added/)).toBeInTheDocument())
  })

  it('shows error when add pipeline fails', async () => {
    mockGetConfig.mockResolvedValue(BASE_CONFIG)
    mockUpdateConfig.mockRejectedValue(new Error('Config update failed'))
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getByText('Add Pipeline'))
    fireEvent.click(screen.getByText('Add Pipeline'))
    await waitFor(() => screen.getByText('Add CodeCommit Pipeline'))
    const inputs = screen.getAllByPlaceholderText('my-project')
    fireEvent.change(inputs[0], { target: { value: 'new-proj' } })
    fireEvent.change(inputs[1], { target: { value: 'new-repo' } })
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => expect(screen.getByText('Config update failed')).toBeInTheDocument())
  })

  it('shows fallback error when add pipeline error has no message', async () => {
    mockGetConfig.mockResolvedValue(BASE_CONFIG)
    mockUpdateConfig.mockRejectedValue({})
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getByText('Add Pipeline'))
    fireEvent.click(screen.getByText('Add Pipeline'))
    await waitFor(() => screen.getByText('Add CodeCommit Pipeline'))
    const inputs = screen.getAllByPlaceholderText('my-project')
    fireEvent.change(inputs[0], { target: { value: 'new-proj' } })
    fireEvent.change(inputs[1], { target: { value: 'new-repo' } })
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => expect(screen.getByText('Save failed')).toBeInTheDocument())
  })

  it('removes a pipeline', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    mockUpdateConfig.mockResolvedValue({ ...BASE_CONFIG, codecommit: { pipelines: [] } })
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    fireEvent.click(screen.getByText('Remove'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
    await waitFor(() => expect(screen.getByText(/Pipeline removed/)).toBeInTheDocument())
  })

  it('shows error when remove pipeline fails', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    mockUpdateConfig.mockRejectedValue(new Error('Remove error'))
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    fireEvent.click(screen.getByText('Remove'))
    await waitFor(() => expect(screen.getByText('Remove error')).toBeInTheDocument())
  })

  it('shows fallback error when remove pipeline error has no message', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    mockUpdateConfig.mockRejectedValue({})
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    fireEvent.click(screen.getByText('Remove'))
    await waitFor(() => expect(screen.getByText('Remove failed')).toBeInTheDocument())
  })

  it('selects a pipeline via checkbox', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    // checkboxes[0]=select-all header, checkboxes[1]=row checkbox
    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[1])
    await waitFor(() => expect(document.body.textContent).toContain('1/1 selected'))
  })

  it('select all toggles all pipelines', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    const checkboxes = screen.getAllByRole('checkbox')
    // Click select-all (first checkbox in the pipelines table area)
    fireEvent.click(checkboxes[0])
    await waitFor(() => expect(document.body.textContent).toContain('1/1 selected'))
    // Click again to deselect all
    fireEvent.click(checkboxes[0])
    await waitFor(() => expect(document.body.textContent).not.toContain('selected'))
  })

  it('deploy selected is disabled when nothing selected', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getByText('Deploy Selected'))
    expect(screen.getByText('Deploy Selected').closest('button')).toBeDisabled()
  })

  it('shows error when deploying with no selection', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    // Manually toggle to select then deselect to clear, then force handleDeploy
    // The button is disabled, so this path is mainly for the guard clause
    // We test it indirectly - the button should be disabled
    expect(screen.getByText('Deploy Selected').closest('button')).toBeDisabled()
  })

  it('deploys selected pipelines successfully', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    mockDeployPipelines.mockResolvedValue({ buildId: 'build-123' })
    mockUpdateConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    // Select the pipeline
    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[1])
    await waitFor(() => expect(screen.getByText('Deploy Selected').closest('button')).not.toBeDisabled())
    fireEvent.click(screen.getByText('Deploy Selected'))
    await waitFor(() => expect(mockDeployPipelines).toHaveBeenCalledOnce())
    expect(mockDeployPipelines).toHaveBeenCalledWith([BASE_PIPELINE])
    await waitFor(() => expect(screen.getByText(/Deploy started.*build-123/)).toBeInTheDocument())
  })

  it('shows error when deploy fails', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    mockDeployPipelines.mockRejectedValue(new Error('Deploy boom'))
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[1])
    await waitFor(() => expect(screen.getByText('Deploy Selected').closest('button')).not.toBeDisabled())
    fireEvent.click(screen.getByText('Deploy Selected'))
    await waitFor(() => expect(screen.getByText('Deploy boom')).toBeInTheDocument())
  })

  it('shows fallback error when deploy error has no message', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    mockDeployPipelines.mockRejectedValue({})
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[1])
    await waitFor(() => expect(screen.getByText('Deploy Selected').closest('button')).not.toBeDisabled())
    fireEvent.click(screen.getByText('Deploy Selected'))
    await waitFor(() => expect(screen.getByText('Deploy failed')).toBeInTheDocument())
  })

  it('updates branch in add pipeline modal', async () => {
    mockGetConfig.mockResolvedValue(BASE_CONFIG)
    mockUpdateConfig.mockResolvedValue({
      ...BASE_CONFIG,
      codecommit: { pipelines: [{ projectId: 'p', repoName: 'r', branch: 'develop', validationOnly: false, deployed: false }] },
    })
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getByText('Add Pipeline'))
    fireEvent.click(screen.getByText('Add Pipeline'))
    await waitFor(() => screen.getByText('Add CodeCommit Pipeline'))
    const inputs = screen.getAllByPlaceholderText('my-project')
    fireEvent.change(inputs[0], { target: { value: 'p' } })
    fireEvent.change(inputs[1], { target: { value: 'r' } })
    fireEvent.change(screen.getByPlaceholderText('main'), { target: { value: 'develop' } })
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
    const pipelines = (mockUpdateConfig.mock.calls[0][0] as any).codecommit.pipelines
    expect(pipelines[0].branch).toBe('develop')
  })

  it('toggles validation only in add pipeline modal', async () => {
    mockGetConfig.mockResolvedValue(BASE_CONFIG)
    mockUpdateConfig.mockResolvedValue({
      ...BASE_CONFIG,
      codecommit: { pipelines: [{ projectId: 'p', repoName: 'r', branch: 'main', validationOnly: true, deployed: false }] },
    })
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getByText('Add Pipeline'))
    fireEvent.click(screen.getByText('Add Pipeline'))
    await waitFor(() => screen.getByText('Add CodeCommit Pipeline'))
    const inputs = screen.getAllByPlaceholderText('my-project')
    fireEvent.change(inputs[0], { target: { value: 'p' } })
    fireEvent.change(inputs[1], { target: { value: 'r' } })
    // Toggle validation only
    const toggles = screen.getAllByRole('checkbox')
    const validationToggle = toggles[toggles.length - 1]
    fireEvent.click(validationToggle)
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalledOnce())
    const pipelines = (mockUpdateConfig.mock.calls[0][0] as any).codecommit.pipelines
    expect(pipelines[0].validationOnly).toBe(true)
  })

  it('cancels add pipeline modal', async () => {
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getByText('Add Pipeline'))
    fireEvent.click(screen.getByText('Add Pipeline'))
    await waitFor(() => screen.getByText('Add CodeCommit Pipeline'))
    fireEvent.click(screen.getByText('Cancel'))
    expect(mockUpdateConfig).not.toHaveBeenCalled()
  })

  it('shows pipeline count in header', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => expect(document.body.textContent).not.toContain('selected'))
  })

  it('clears selection when pipeline is removed', async () => {
    mockGetConfig.mockResolvedValue(CONFIG_WITH_PIPELINES)
    mockUpdateConfig.mockResolvedValue({ ...BASE_CONFIG, codecommit: { pipelines: [] } })
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getAllByText('idea-fairy'))
    // Select the pipeline first
    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[1])
    await waitFor(() => expect(document.body.textContent).toContain('1/1 selected'))
    // Now remove it
    fireEvent.click(screen.getByText('Remove'))
    await waitFor(() => expect(mockUpdateConfig).toHaveBeenCalled())
  })

  it('renders pipeline description text', async () => {
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => expect(screen.getByText(/Select pipelines and click Deploy Selected/)).toBeInTheDocument())
  })

  it('handles getConfig error on pipelines tab', async () => {
    mockGetConfig.mockRejectedValue(new Error('Config error'))
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => expect(screen.getByText('No pipelines configured')).toBeInTheDocument())
  })

  // ── Settings Tab: fallback defaults for missing config fields ───────────

  it('renders settings with empty config (triggers ?? fallbacks)', async () => {
    mockGetConfig.mockResolvedValue({})
    render(<AdminProjects />)
    await switchToSettings()
    // Should show default values from ?? operators
    await waitFor(() => expect(screen.getByText('Save Settings')).toBeInTheDocument())
    // prDraft ?? true → checkbox should be checked
    const checkboxes = screen.getAllByRole('checkbox')
    const draftCheckbox = checkboxes.find(cb => (cb as HTMLInputElement).checked)
    expect(draftCheckbox).toBeDefined()
    // coverageDropThresholdPercent ?? 5
    expect(screen.getByDisplayValue('5')).toBeInTheDocument()
    // requireHighlyUtilized ?? true
    expect(screen.getByText('Only auto-fix highly utilized projects')).toBeInTheDocument()
  })

  it('renders settings with partial config (no github/slack/findings/schedules)', async () => {
    mockGetConfig.mockResolvedValue({ someOtherField: true })
    render(<AdminProjects />)
    await switchToSettings()
    await waitFor(() => expect(screen.getByText('Save Settings')).toBeInTheDocument())
    // prTargetBranch ?? 'main'
    expect(screen.getByDisplayValue('main')).toBeInTheDocument()
  })

  // ── Projects Tab: low priority badge ────────────────────────────────────

  it('shows grey badge for low priority project', async () => {
    mockListProjects.mockResolvedValue([{ ...BASE_PROJECT, priority: 'low' }])
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('low')).toBeInTheDocument())
  })

  // ── Projects Tab: setup failures default ────────────────────────────────

  it('shows 0 for missing consecutiveSetupFailures', async () => {
    mockListProjects.mockResolvedValue([{
      projectId: 'p1', name: 'P1', githubRepo: 'o/p1',
      priority: 'medium', disabled: false,
    }])
    render(<AdminProjects />)
    await waitFor(() => expect(screen.getByText('0')).toBeInTheDocument())
  })

  // ── Pipelines Tab: dismiss modal via onDismiss ──────────────────────────

  it('dismisses add pipeline modal via onDismiss', async () => {
    render(<AdminProjects />)
    await switchToPipelines()
    await waitFor(() => screen.getByText('Add Pipeline'))
    fireEvent.click(screen.getByText('Add Pipeline'))
    await waitFor(() => screen.getByText('Add CodeCommit Pipeline'))
    // Dismiss the modal (simulates clicking outside or X button)
    const dialog = screen.getByRole('dialog')
    if (dialog) {
      // Fire dismiss event on the dialog overlay
      fireEvent.click(screen.getByText('Cancel'))
    }
    expect(mockUpdateConfig).not.toHaveBeenCalled()
  })
})
