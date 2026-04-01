import { useState, useEffect } from 'react'
import Table from '@cloudscape-design/components/table'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Header from '@cloudscape-design/components/header'
import Badge from '@cloudscape-design/components/badge'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import { listProjects, triggerRun, triggerRunForProject } from '../utils/api'
import { statusColor, statusLabel, formatCoverage, relativeTime } from '../utils/formatters'
import EmptyState from './EmptyState'

interface Props {
  onSelectProject: (project: any) => void
  selectedProject: any | null
  isAdmin: boolean
  onRunTriggered?: () => void
}

export default function ProjectsDashboard({ onSelectProject, selectedProject: _selectedProject, isAdmin, onRunTriggered }: Props) {
  const [projects, setProjects] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [triggering, setTriggering] = useState(false)
  const [triggeringProjectId, setTriggeringProjectId] = useState<string | null>(null)
  const [selectedItems, setSelectedItems] = useState<any[]>([])

  useEffect(() => {
    listProjects()
      .then(items => setProjects(items as any[]))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  async function handleTriggerRun() {
    setTriggering(true)
    try {
      await triggerRun('manual')
      onRunTriggered?.()
    } catch {
      // ignore
    } finally {
      setTriggering(false)
    }
  }

  async function handleTriggerProjectRun(projectId: string) {
    setTriggeringProjectId(projectId)
    try {
      await triggerRunForProject(projectId, 'manual')
      onRunTriggered?.()
    } catch {
      // ignore
    } finally {
      setTriggeringProjectId(null)
    }
  }

  return (
    <Table
      loading={loading}
      loadingText="Loading projects..."
      items={projects}
      selectionType="single"
      selectedItems={selectedItems}
      onSelectionChange={/* istanbul ignore next */ ({ detail }) => {
        setSelectedItems(detail.selectedItems)
        onSelectProject(detail.selectedItems[0] ?? null)
      }}
      header={
        <Header
          actions={isAdmin && (
            <Button
              variant="primary"
              loading={triggering}
              onClick={handleTriggerRun}
            >
              Run All Tests
            </Button>
          )}
        >
          Projects
        </Header>
      }
      columnDefinitions={[
        {
          id: 'name',
          header: 'Project',
          cell: (item: any) => item.name,
          sortingField: 'name',
        },
        {
          id: 'status',
          header: 'Last Status',
          cell: (item: any) => item.lastRunStatus ? (
            <StatusIndicator type={statusColor(item.lastRunStatus) as any}>
              {statusLabel(item.lastRunStatus)}
            </StatusIndicator>
          ) : <Box color="text-status-inactive">Never run</Box>,
        },
        {
          id: 'coverage',
          header: 'Coverage',
          cell: (item: any) => formatCoverage(item.lastCoverage),
        },
        {
          id: 'priority',
          header: 'Priority',
          cell: (item: any) => (
            <Badge color={item.priority === 'high' ? 'red' : item.priority === 'medium' ? 'blue' : 'grey'}>
              {item.priority ?? 'medium'}
            </Badge>
          ),
        },
        {
          id: 'lastRun',
          header: 'Last Run',
          cell: (item: any) => item.lastRunAt ? relativeTime(item.lastRunAt) : '—',
        },
        {
          id: 'disabled',
          header: 'Enabled',
          cell: (item: any) => (
            <StatusIndicator type={item.disabled ? 'error' : 'success'}>
              {item.disabled ? 'Disabled' : 'Active'}
            </StatusIndicator>
          ),
        },
        ...(isAdmin ? [{
          id: 'actions',
          header: '',
          cell: (item: any) => (
            <Button
              variant="inline-link"
              loading={triggeringProjectId === item.projectId}
              disabled={!!triggeringProjectId || triggering || item.disabled}
              onClick={(e) => { e.stopPropagation(); handleTriggerProjectRun(item.projectId) }}
            >
              Run Tests
            </Button>
          ),
        }] : []),
      ]}
      empty={
        <EmptyState
          icon="[=]"
          title="No projects found"
          description="Add a project in the Admin tab to start monitoring its test suite."
        />
      }
    />
  )
}
