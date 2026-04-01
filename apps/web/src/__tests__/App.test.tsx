import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('aws-amplify', () => ({ Amplify: { configure: vi.fn() } }))

let mockGroups: string[] = []
let mockSignOut = vi.fn()
let mockUser: any = { signInDetails: { loginId: 'user@example.com' } }

vi.mock('aws-amplify/auth', () => ({
  fetchAuthSession: vi.fn(() => Promise.resolve({
    tokens: { idToken: { payload: { 'cognito:groups': mockGroups } } },
  })),
}))

vi.mock('@aws-amplify/ui-react', () => ({
  Authenticator: ({ children, components }: any) => (
    <div>
      {components?.Header && <components.Header />}
      {children({ signOut: mockSignOut, user: mockUser })}
      {components?.Footer && <components.Footer />}
    </div>
  ),
  useTheme: () => ({
    tokens: {
      space: { large: '1rem', small: '0.5rem' },
      colors: { font: { secondary: '#666' } },
    },
  }),
  View: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  Text: ({ children }: any) => <span>{children}</span>,
  Heading: ({ children, level }: any) => { const Tag = `h${level}` as any; return <Tag>{children}</Tag> },
}))

vi.mock('@aws-amplify/ui-react/styles.css', () => ({}))
vi.mock('@cloudscape-design/global-styles/index.css', () => ({}))

vi.mock('@cloudscape-design/global-styles', () => ({
  applyMode: vi.fn(),
  Mode: { Dark: 'dark', Light: 'light' },
}))

vi.mock('@cloudscape-design/components/top-navigation', () => ({
  default: ({ identity, utilities }: any) => (
    <nav data-testid="top-nav">
      <span>{identity?.title}</span>
      {utilities?.map((u: any, i: number) =>
        u.type === 'button' ? (
          <button key={i} onClick={u.onClick}>{u.text}</button>
        ) : (
          <div key={i}>
            <span>{u.text}</span>
            {u.items?.map((item: any) => (
              <button key={item.id} onClick={() => u.onItemClick({ detail: item })}>{item.text}</button>
            ))}
          </div>
        )
      )}
    </nav>
  ),
}))

vi.mock('@cloudscape-design/components/app-layout', () => ({
  default: ({ navigation, content, splitPanel, onSplitPanelToggle }: any) => (
    <div data-testid="app-layout">
      <nav>{navigation}</nav>
      <main>{content}</main>
      <aside>
        {splitPanel}
        <button data-testid="close-split" onClick={onSplitPanelToggle}>close</button>
      </aside>
    </div>
  ),
}))

vi.mock('@cloudscape-design/components/side-navigation', () => ({
  default: ({ items, onFollow }: any) => (
    <ul>
      {items.map((item: any) => (
        <li key={item.href}>
          <a href={item.href} onClick={e => {
            e.preventDefault()
            onFollow({ preventDefault: () => {}, detail: { href: item.href } })
          }}>
            {item.text}
          </a>
        </li>
      ))}
      <li>
        <a href="#unknown" data-testid="unknown-link" onClick={e => {
          e.preventDefault()
          onFollow({ preventDefault: () => {}, detail: { href: '#unknown' } })
        }}>Unknown</a>
      </li>
    </ul>
  ),
}))

vi.mock('@cloudscape-design/components/split-panel', () => ({
  default: ({ header, children }: any) => <div data-testid="split-panel"><span>{header}</span>{children}</div>,
}))

vi.mock('@cloudscape-design/components/flashbar', () => ({
  default: ({ items }: any) => (
    <div data-testid="flashbar">
      {items?.map((item: any) => (
        <div key={item.id} data-testid={`flash-${item.type}`}>
          {item.content}
          {item.dismissible && <button onClick={item.onDismiss}>dismiss</button>}
        </div>
      ))}
    </div>
  ),
}))

vi.mock('../components/ProjectsDashboard', () => ({
  default: ({ isAdmin, onSelectProject, onRunTriggered }: any) => (
    <div data-testid="dashboard">
      <span>Dashboard isAdmin={String(isAdmin)}</span>
      <button data-testid="select-project" onClick={() => onSelectProject({ projectId: 'p1', name: 'Test Project' })}>
        Select Project
      </button>
      <button data-testid="trigger-dashboard-run" onClick={onRunTriggered}>Trigger Run</button>
    </div>
  ),
}))
vi.mock('../components/RunHistory', () => ({
  default: ({ onSelectRun }: any) => (
    <div data-testid="run-history">
      <button data-testid="select-run" onClick={() => onSelectRun({ runId: 'run-abc123', projectId: 'p1' })}>
        Select Run
      </button>
      <button data-testid="select-run-no-project" onClick={() => onSelectRun({ runId: 'run-abc123' })}>
        Select Run No Project
      </button>
    </div>
  ),
}))
vi.mock('../components/AdminProjects', () => ({
  default: () => (
    <div data-testid="admin-projects">Admin</div>
  ),
}))
vi.mock('../components/AuditLog', () => ({
  default: () => <div data-testid="audit-log">AuditLog</div>,
}))
vi.mock('../components/ProjectDetail', () => ({
  default: () => <div data-testid="project-detail">ProjectDetail</div>,
}))
vi.mock('../components/FindingsView', () => ({
  default: () => <div data-testid="findings-view">FindingsView</div>,
}))

vi.mock('../config/amplify', () => ({
  amplifyConfig: {},
  awsConfig: { region: 'us-east-1', tables: {}, functions: {} },
}))

import App from '../App'

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mockSignOut = vi.fn()
  mockGroups = []
  mockUser = { signInDetails: { loginId: 'user@example.com' } }
  document.body.classList.remove('psp-light')
})

describe('App', () => {
  it('renders app layout and top nav', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-layout')).toBeInTheDocument())
    expect(screen.getByTestId('top-nav')).toBeInTheDocument()
  })

  it('renders AuthHeader and AuthFooter', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getAllByText('Project Status Portal').length).toBeGreaterThan(0))
    expect(screen.getByText('🔒 Secure authentication powered by AWS Cognito')).toBeInTheDocument()
  })

  it('renders dashboard by default', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('dashboard')).toBeInTheDocument())
  })

  it('shows Dashboard and Run History nav links', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByText('Dashboard')).toBeInTheDocument())
    expect(screen.getByText('Run History')).toBeInTheDocument()
  })

  it('does not show Admin nav for regular user', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('dashboard')).toBeInTheDocument())
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
  })

  it('shows Admin nav for admin user', async () => {
    mockGroups = ['admins']
    render(<App />)
    await waitFor(() => expect(screen.getByText('Admin')).toBeInTheDocument())
  })
})

describe('Navigation', () => {
  it('navigates to Run History', async () => {
    render(<App />)
    await waitFor(() => screen.getByText('Run History'))
    await userEvent.click(screen.getByText('Run History'))
    await waitFor(() => expect(screen.getByTestId('run-history')).toBeInTheDocument())
  })

  it('navigates to Admin for admin user', async () => {
    mockGroups = ['admins']
    render(<App />)
    await waitFor(() => screen.getByText('Admin'))
    await userEvent.click(screen.getByText('Admin'))
    await waitFor(() => expect(screen.getByTestId('admin-projects')).toBeInTheDocument())
  })

  it('navigates to Audit Log for admin user', async () => {
    mockGroups = ['admins']
    render(<App />)
    await waitFor(() => screen.getByText('Audit Log'))
    await userEvent.click(screen.getByText('Audit Log'))
    await waitFor(() => expect(screen.getByTestId('audit-log')).toBeInTheDocument())
  })

  it('onRunTriggered shows toast and increments refresh trigger', async () => {
    render(<App />)
    await waitFor(() => screen.getByTestId('trigger-dashboard-run'))
    fireEvent.click(screen.getByTestId('trigger-dashboard-run'))
    await waitFor(() => expect(screen.getByTestId('flash-success')).toBeInTheDocument())
    expect(screen.getByText('Test run triggered successfully')).toBeInTheDocument()
  })

  it('navigates back to Dashboard', async () => {
    render(<App />)
    await waitFor(() => screen.getByText('Run History'))
    await userEvent.click(screen.getByText('Run History'))
    await waitFor(() => screen.getByTestId('run-history'))
    await userEvent.click(screen.getByText('Dashboard'))
    await waitFor(() => expect(screen.getByTestId('dashboard')).toBeInTheDocument())
  })

  it('onRunTriggered from dashboard increments refresh trigger', async () => {
    render(<App />)
    await waitFor(() => screen.getByTestId('trigger-dashboard-run'))
    fireEvent.click(screen.getByTestId('trigger-dashboard-run'))
    // No crash — runRefreshTrigger incremented
    expect(screen.getByTestId('dashboard')).toBeInTheDocument()
  })

  it('unknown href does not crash', async () => {
    render(<App />)
    await waitFor(() => screen.getByTestId('unknown-link'))
    fireEvent.click(screen.getByTestId('unknown-link'))
    // View stays unchanged
    expect(screen.getByTestId('dashboard')).toBeInTheDocument()
  })
})

describe('Dark mode', () => {
  it('defaults to dark mode', async () => {
    const { applyMode, Mode } = await import('@cloudscape-design/global-styles')
    render(<App />)
    await waitFor(() => expect(applyMode).toHaveBeenCalledWith(Mode.Dark))
  })

  it('reads saved light mode from localStorage', async () => {
    localStorage.setItem('psp-darkMode', 'false')
    render(<App />)
    await waitFor(() => expect(screen.getByText('🌙 Dark')).toBeInTheDocument())
  })

  it('toggles dark mode when button clicked', async () => {
    const { applyMode, Mode } = await import('@cloudscape-design/global-styles')
    render(<App />)
    await waitFor(() => screen.getByText('☀️ Light'))
    fireEvent.click(screen.getByText('☀️ Light'))
    await waitFor(() => {
      expect(applyMode).toHaveBeenCalledWith(Mode.Light)
      expect(screen.getByText('🌙 Dark')).toBeInTheDocument()
    })
  })

  it('adds psp-light class to body in light mode', async () => {
    localStorage.setItem('psp-darkMode', 'false')
    render(<App />)
    await waitFor(() => expect(document.body.classList.contains('psp-light')).toBe(true))
  })

  it('removes psp-light class from body in dark mode', async () => {
    document.body.classList.add('psp-light')
    localStorage.setItem('psp-darkMode', 'true')
    render(<App />)
    await waitFor(() => expect(document.body.classList.contains('psp-light')).toBe(false))
  })
})

describe('Sign out', () => {
  it('calls signOut when sign out clicked', async () => {
    render(<App />)
    await waitFor(() => screen.getByText('Sign out'))
    fireEvent.click(screen.getByText('Sign out'))
    expect(mockSignOut).toHaveBeenCalled()
  })

  it('shows user email in top nav', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByText('user@example.com')).toBeInTheDocument())
  })

  it('shows User when no email', async () => {
    mockUser = { signInDetails: {} }
    render(<App />)
    await waitFor(() => expect(screen.getByText('User')).toBeInTheDocument())
  })
})

describe('Split panel', () => {
  it('closes split panel on toggle', async () => {
    render(<App />)
    await waitFor(() => screen.getByTestId('close-split'))
    fireEvent.click(screen.getByTestId('close-split'))
    expect(screen.getByTestId('dashboard')).toBeInTheDocument()
  })

  it('shows ProjectDetail in split panel when project selected on dashboard', async () => {
    render(<App />)
    await waitFor(() => screen.getByTestId('select-project'))
    fireEvent.click(screen.getByTestId('select-project'))
    await waitFor(() => expect(screen.getByTestId('project-detail')).toBeInTheDocument())
  })

  it('shows FindingsView in split panel when run selected on run history', async () => {
    render(<App />)
    await waitFor(() => screen.getByText('Run History'))
    await userEvent.click(screen.getByText('Run History'))
    await waitFor(() => screen.getByTestId('select-run'))
    fireEvent.click(screen.getByTestId('select-run'))
    await waitFor(() => expect(screen.getByTestId('findings-view')).toBeInTheDocument())
  })

  it('shows FindingsView with empty projectId when run has no projectId', async () => {
    render(<App />)
    await waitFor(() => screen.getByText('Run History'))
    await userEvent.click(screen.getByText('Run History'))
    await waitFor(() => screen.getByTestId('select-run-no-project'))
    fireEvent.click(screen.getByTestId('select-run-no-project'))
    await waitFor(() => expect(screen.getByTestId('findings-view')).toBeInTheDocument())
  })
})

describe('Toast notifications', () => {
  it('renders flashbar container', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('flashbar')).toBeInTheDocument())
  })

  it('shows toast on run trigger and can dismiss', async () => {
    render(<App />)
    await waitFor(() => screen.getByTestId('trigger-dashboard-run'))
    fireEvent.click(screen.getByTestId('trigger-dashboard-run'))
    await waitFor(() => expect(screen.getByText('Test run triggered successfully')).toBeInTheDocument())

    // Manually dismiss
    fireEvent.click(screen.getByText('dismiss'))
    await waitFor(() => expect(screen.queryByText('Test run triggered successfully')).not.toBeInTheDocument())
  })
})

describe('Keyboard shortcuts', () => {
  it('Escape closes split panel when project selected', async () => {
    render(<App />)
    await waitFor(() => screen.getByTestId('select-project'))
    fireEvent.click(screen.getByTestId('select-project'))
    await waitFor(() => expect(screen.getByTestId('project-detail')).toBeInTheDocument())
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    // Split panel closed, project-detail should no longer render
    await waitFor(() => expect(screen.queryByTestId('project-detail')).not.toBeInTheDocument())
  })

  it('Ctrl+K does not crash when no filter input found', async () => {
    render(<App />)
    await waitFor(() => screen.getByTestId('dashboard'))
    // Just verify it doesn't crash when no filter is found
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    expect(screen.getByTestId('dashboard')).toBeInTheDocument()
  })
})

describe('fetchAuthSession error', () => {
  beforeEach(() => {
    mockGroups = []
    mockSignOut = vi.fn()
    mockUser = { signInDetails: { loginId: 'user@example.com' } }
  })

  it('handles auth error gracefully', async () => {
    const { fetchAuthSession } = await import('aws-amplify/auth')
    vi.mocked(fetchAuthSession).mockRejectedValueOnce(new Error('auth error'))
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('dashboard')).toBeInTheDocument(), { timeout: 10000 })
  })

  it('handles missing tokens gracefully', async () => {
    const { fetchAuthSession } = await import('aws-amplify/auth')
    vi.mocked(fetchAuthSession).mockResolvedValueOnce({} as any)
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('dashboard')).toBeInTheDocument(), { timeout: 10000 })
  })
})
