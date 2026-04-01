/**
 * E2E entry point — bypasses Cognito Authenticator, injects user from window.__E2E_USER__.
 */
import React, { useState, useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import { Amplify } from 'aws-amplify'
import '@aws-amplify/ui-react/styles.css'
import '@cloudscape-design/global-styles/index.css'
import AppLayout from '@cloudscape-design/components/app-layout'
import SideNavigation from '@cloudscape-design/components/side-navigation'
import TopNavigation from '@cloudscape-design/components/top-navigation'
import SplitPanel from '@cloudscape-design/components/split-panel'
import { applyMode, Mode } from '@cloudscape-design/global-styles'
import { amplifyConfig } from '../config/amplify'
import ProjectsDashboard from '../components/ProjectsDashboard'
import ProjectDetail from '../components/ProjectDetail'
import RunHistory from '../components/RunHistory'
import FindingsView from '../components/FindingsView'
import AdminProjects from '../components/AdminProjects'

Amplify.configure(amplifyConfig)

type ActiveView = 'dashboard' | 'runs' | 'admin'

function E2EApp() {
  const e2eUser = (window as any).__E2E_USER__ ?? { userId: 'e2e-user', email: 'e2e@test.com', groups: [] }
  const isAdmin = (e2eUser.groups ?? []).includes('admins')

  const params = new URLSearchParams(window.location.search)
  const initialHash = window.location.hash.replace('#', '') as ActiveView
  const validViews: ActiveView[] = ['dashboard', 'runs', 'admin']

  const [darkMode, setDarkMode] = useState(true)
  const [activeView, setActiveView] = useState<ActiveView>(
    validViews.includes(initialHash) ? initialHash : 'dashboard'
  )
  const [selectedProject, setSelectedProject] = useState<any | null>(null)
  const [navOpen, setNavOpen] = useState(!params.has('nav-closed'))

  useEffect(() => {
    applyMode(darkMode ? Mode.Dark : Mode.Light)
  }, [darkMode])

  const viewMap: Record<string, ActiveView> = {
    '#dashboard': 'dashboard',
    '#runs': 'runs',
    '#admin': 'admin',
  }

  const navItems = [
    { type: 'link' as const, text: 'Dashboard', href: '#dashboard' },
    { type: 'link' as const, text: 'Run History', href: '#runs' },
    ...(isAdmin ? [{ type: 'link' as const, text: 'Admin', href: '#admin' }] : []),
  ]

  const renderView = () => {
    switch (activeView) {
      case 'dashboard':
        return (
          <ProjectsDashboard
            onSelectProject={setSelectedProject}
            selectedProject={selectedProject}
            isAdmin={isAdmin}
          />
        )
      case 'runs':
        return <RunHistory onSelectRun={setSelectedProject} />
      case 'admin':
        return <AdminProjects />
      default:
        return null
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <div id="top-nav" style={{ position: 'sticky', top: 0, zIndex: 1000 }}>
        <TopNavigation
          identity={{ href: '#dashboard', title: 'Project Status Portal' }}
          utilities={[
            {
              type: 'button',
              text: darkMode ? '☀️ Light' : '🌙 Dark',
              onClick: () => setDarkMode(d => !d),
            },
          ]}
        />
      </div>
      <div style={{ flex: 1, overflow: 'hidden' }}>
        <AppLayout
          toolsHide
          headerSelector="#top-nav"
          navigationOpen={navOpen}
          onNavigationChange={({ detail }) => setNavOpen(detail.open)}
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
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <E2EApp />
  </React.StrictMode>
)
