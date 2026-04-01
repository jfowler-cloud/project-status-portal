import { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react'
import { Amplify } from 'aws-amplify'
import { fetchAuthSession } from 'aws-amplify/auth'
import { Authenticator, useTheme, View, Text, Heading } from '@aws-amplify/ui-react'
import '@aws-amplify/ui-react/styles.css'
import '@cloudscape-design/global-styles/index.css'
import AppLayout from '@cloudscape-design/components/app-layout'
import SideNavigation from '@cloudscape-design/components/side-navigation'
import TopNavigation from '@cloudscape-design/components/top-navigation'
import SplitPanel from '@cloudscape-design/components/split-panel'
import Flashbar from '@cloudscape-design/components/flashbar'
import { applyMode, Mode } from '@cloudscape-design/global-styles'
import { amplifyConfig } from './config/amplify'
import ProjectsDashboard from './components/ProjectsDashboard'
import ProjectDetail from './components/ProjectDetail'
import RunHistory from './components/RunHistory'
import FindingsView from './components/FindingsView'
import AdminProjects from './components/AdminProjects'
import AuditLog from './components/AuditLog'

Amplify.configure(amplifyConfig)

type ActiveView = 'dashboard' | 'runs' | 'admin' | 'audit'

type ToastType = 'success' | 'error' | 'warning' | 'info'

interface FlashItem {
  id: string
  type: 'success' | 'error' | 'warning' | 'info'
  content: string
  dismissible: boolean
  onDismiss: () => void
}

interface ToastContextType {
  toast: (type: ToastType, content: string) => void
}

export const ToastContext = createContext<ToastContextType>({
  toast: /* istanbul ignore next */ () => {},
})

export function useToast() {
  return useContext(ToastContext)
}

/* istanbul ignore next */
function AuthHeader() {
  const { tokens } = useTheme()
  return (
    <View textAlign="center" padding={tokens.space.large}>
      <Text fontSize="4xl">📊</Text>
      <Heading level={3} marginTop={tokens.space.small}>Project Status Portal</Heading>
      <Text fontSize="small" color={tokens.colors.font.secondary}>
        Automated test monitoring and fix orchestration
      </Text>
    </View>
  )
}

/* istanbul ignore next */
function AuthFooter() {
  const { tokens } = useTheme()
  return (
    <View textAlign="center" padding={tokens.space.large}>
      <Text fontSize="small" color={tokens.colors.font.secondary}>
        🔒 Secure authentication powered by AWS Cognito
      </Text>
    </View>
  )
}

function getUserRole(groups: string[]): 'admin' | 'user' {
  if (groups.includes('admins')) return 'admin'
  return 'user'
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('psp-darkMode')
    return saved !== null ? JSON.parse(saved) : true
  })
  const [activeView, setActiveView] = useState<ActiveView>('dashboard')
  const [groups, setGroups] = useState<string[]>([])
  const [selectedProject, setSelectedProject] = useState<any | null>(null)
  const [runRefreshTrigger, setRunRefreshTrigger] = useState(0)
  const [flashItems, setFlashItems] = useState<FlashItem[]>([])
  const flashIdRef = useRef(0)

  const toast = useCallback((type: ToastType, content: string) => {
    const id = String(++flashIdRef.current)
    const item: FlashItem = {
      id,
      type,
      content,
      dismissible: true,
      onDismiss: () => setFlashItems(prev => prev.filter(f => f.id !== id)),
    }
    setFlashItems(prev => [...prev, item])
    setTimeout(() => {
      setFlashItems(prev => prev.filter(f => f.id !== id))
    }, 5000)
  }, [])

  useEffect(() => {
    fetchAuthSession().then(session => {
      const g: string[] = (session.tokens?.idToken?.payload?.['cognito:groups'] as string[]) ?? []
      setGroups(g)
    }).catch(() => {})
  }, [])

  useEffect(() => {
    applyMode(darkMode ? Mode.Dark : Mode.Light)
    localStorage.setItem('psp-darkMode', JSON.stringify(darkMode))
    if (darkMode) {
      document.body.classList.remove('psp-light')
    } else {
      document.body.classList.add('psp-light')
    }
  }, [darkMode])

  // Keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // Ctrl+K / Cmd+K -> focus filter input
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        const filterInput = document.querySelector<HTMLInputElement>('[class*="filtering"] input, [data-testid="text-filter"] input, input[placeholder*="Filter"]')
        if (filterInput) filterInput.focus()
      }
      // Escape -> close split panel / modal
      if (e.key === 'Escape') {
        if (selectedProject) {
          setSelectedProject(null)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedProject])

  const viewMap: Record<string, ActiveView> = {
    '#dashboard': 'dashboard',
    '#runs': 'runs',
    '#admin': 'admin',
    '#audit': 'audit',
  }

  return (
    <ToastContext.Provider value={{ toast }}>
      <Authenticator
        components={{ Header: AuthHeader, Footer: AuthFooter }}
        formFields={{
          signIn: {
            username: { placeholder: 'Enter your email', label: 'Email' },
            password: { placeholder: 'Enter your password', label: 'Password' },
          },
        }}
      >
        {({ signOut, user }) => {
          const role = getUserRole(groups)
          const isAdmin = role === 'admin'
          const userEmail = (user as any)?.signInDetails?.loginId ?? ''

          const navItems = [
            { type: 'link' as const, text: 'Dashboard', href: '#dashboard' },
            { type: 'link' as const, text: 'Run History', href: '#runs' },
            ...(isAdmin ? [
              { type: 'link' as const, text: 'Admin', href: '#admin' },
              { type: 'link' as const, text: 'Audit Log', href: '#audit' },
            ] : []),
          ]

          const renderView = () => {
            switch (activeView) {
              case 'dashboard':
                return (
                  <ProjectsDashboard
                    onSelectProject={setSelectedProject}
                    selectedProject={selectedProject}
                    isAdmin={isAdmin}
                    onRunTriggered={() => {
                      setRunRefreshTrigger(t => t + 1)
                      toast('success', 'Test run triggered successfully')
                    }}
                  />
                )
              case 'runs':
                return <RunHistory onSelectRun={setSelectedProject} refreshTrigger={runRefreshTrigger} />
              case 'admin':
                return <AdminProjects />
              case 'audit':
                return <AuditLog />
              /* istanbul ignore next */
              default:
                return null
            }
          }

          return (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
              <div className="toast-container">
                <Flashbar items={flashItems} />
              </div>
              <div id="top-nav" style={{ position: 'sticky', top: 0, zIndex: 1000 }}>
                <TopNavigation
                  identity={{ href: '#dashboard', title: 'Project Status Portal' }}
                  utilities={[
                    {
                      type: 'button',
                      text: darkMode ? '☀️ Light' : '🌙 Dark',
                      onClick: () => setDarkMode(d => !d),
                    },
                    {
                      type: 'menu-dropdown',
                      text: userEmail || 'User',
                      description: userEmail,
                      iconName: 'user-profile',
                      items: [{ id: 'signout', text: 'Sign out' }],
                      onItemClick: /* istanbul ignore next */ ({ detail }: any) => {
                        if (detail.id === 'signout') signOut?.()
                      },
                    },
                  ]}
                />
              </div>
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <AppLayout
                  toolsHide
                  headerSelector="#top-nav"
                  splitPanelOpen={!!selectedProject}
                  splitPanelPreferences={{ position: 'side' }}
                  onSplitPanelToggle={() => setSelectedProject(null)}
                  splitPanel={
                    <SplitPanel
                      header={selectedProject?.name ?? selectedProject?.runId?.slice(0, 8) ?? 'Detail'}
                      hidePreferencesButton
                    >
                      {selectedProject && activeView === 'dashboard' && (
                        <ProjectDetail project={selectedProject} isAdmin={isAdmin} />
                      )}
                      {selectedProject && activeView === 'runs' && (
                        <FindingsView
                          projectId={selectedProject.projectId ?? ''}
                          runId={selectedProject.runId}
                          isAdmin={isAdmin}
                          currentRunId={selectedProject.runId}
                        />
                      )}
                    </SplitPanel>
                  }
                  navigation={
                    <SideNavigation
                      header={{ text: 'PSP', href: '#dashboard' }}
                      items={navItems}
                      activeHref={`#${activeView}`}
                      onFollow={e => {
                        e.preventDefault()
                        const view = viewMap[e.detail.href]
                        if (view) { setActiveView(view); setSelectedProject(null) }
                      }}
                    />
                  }
                  content={renderView()}
                />
              </div>
            </div>
          )
        }}
      </Authenticator>
    </ToastContext.Provider>
  )
}
