import { useState, useEffect, useCallback, useMemo } from 'react'
import Table from '@cloudscape-design/components/table'
import Header from '@cloudscape-design/components/header'
import Badge from '@cloudscape-design/components/badge'
import Button from '@cloudscape-design/components/button'
import TextFilter from '@cloudscape-design/components/text-filter'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import { listProjects, listTestRuns, listFindings } from '../utils/api'
import { relativeTime } from '../utils/formatters'
import EmptyState from './EmptyState'

type EntityType = 'project' | 'run' | 'finding'

interface AuditEntry {
  id: string
  entityType: EntityType
  entityId: string
  action: string
  timestamp: number
}

const ENTITY_OPTIONS = [
  { label: 'All', value: 'all' },
  { label: 'Project', value: 'project' },
  { label: 'Run', value: 'run' },
  { label: 'Finding', value: 'finding' },
]

function entityBadgeColor(type: EntityType): string {
  switch (type) {
    case 'project': return 'blue'
    case 'run': return 'green'
    case 'finding': return 'red'
    default: return 'grey'
  }
}

export default function AuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [filterText, setFilterText] = useState('')
  const [entityFilter, setEntityFilter] = useState(ENTITY_OPTIONS[0])

  const fetchAuditData = useCallback(async () => {
    setLoading(true)
    try {
      const [projects, runs] = await Promise.all([
        listProjects().catch(() => []),
        listTestRuns().catch(() => []),
      ])

      const auditEntries: AuditEntry[] = []

      // Project entries
      for (const p of projects as any[]) {
        auditEntries.push({
          id: `project-${p.projectId}`,
          entityType: 'project',
          entityId: p.projectId,
          action: p.disabled
            ? `Project "${p.name}" disabled`
            : p.lastRunStatus
              ? `Project "${p.name}" last ran with status ${p.lastRunStatus}`
              : `Project "${p.name}" added`,
          timestamp: p.lastRunAt || p.createdAt || 0,
        })
      }

      // Run entries
      for (const r of runs as any[]) {
        const summary = (r as any).summary
        const detail = summary ? ` (${summary.passed}/${summary.total} passed)` : ''
        auditEntries.push({
          id: `run-${(r as any).runId}`,
          entityType: 'run',
          entityId: ((r as any).runId ?? '').slice(0, 8),
          action: `Test run ${(r as any).status}${detail} - triggered by ${(r as any).triggeredBy ?? 'unknown'}`,
          timestamp: (r as any).createdAt || 0,
        })
      }

      // Fetch findings for all projects
      const findingResults = await Promise.all(
        (projects as any[]).map(p =>
          listFindings(p.projectId).catch(() => [])
        )
      )
      for (let i = 0; i < (projects as any[]).length; i++) {
        const projectId = (projects as any[])[i].projectId
        for (const f of findingResults[i] as any[]) {
          auditEntries.push({
            id: `finding-${f.findingId}`,
            entityType: 'finding',
            entityId: f.findingId,
            action: `[${f.severity}] ${f.title} (${projectId})`,
            timestamp: f.createdAt || 0,
          })
        }
      }

      // Sort by timestamp descending
      auditEntries.sort((a, b) => b.timestamp - a.timestamp)
      setEntries(auditEntries)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchAuditData()
  }, [fetchAuditData])

  const filteredEntries = useMemo(() => {
    let result = entries
    if (entityFilter.value !== 'all') {
      result = result.filter(e => e.entityType === entityFilter.value)
    }
    if (filterText) {
      const lower = filterText.toLowerCase()
      result = result.filter(e =>
        e.action.toLowerCase().includes(lower) ||
        e.entityId.toLowerCase().includes(lower)
      )
    }
    return result
  }, [entries, entityFilter, filterText])

  return (
    <Table
      loading={loading}
      loadingText="Loading audit log..."
      items={filteredEntries}
      header={
        <Header
          actions={
            <Button iconName="refresh" variant="icon" onClick={fetchAuditData} loading={loading} ariaLabel="Refresh" />
          }
        >
          Audit Log
        </Header>
      }
      filter={
        <SpaceBetween direction="horizontal" size="xs">
          <TextFilter
            filteringText={filterText}
            filteringPlaceholder="Filter activity..."
            onChange={({ detail }) => setFilterText(detail.filteringText)}
          />
          <Select
            selectedOption={entityFilter}
            options={ENTITY_OPTIONS}
            onChange={({ detail }) => setEntityFilter(detail.selectedOption as any)}
          />
        </SpaceBetween>
      }
      columnDefinitions={[
        {
          id: 'entity',
          header: 'Entity',
          width: 120,
          cell: (item: AuditEntry) => (
            <Badge color={entityBadgeColor(item.entityType) as any}>
              {item.entityType}
            </Badge>
          ),
        },
        {
          id: 'entityId',
          header: 'ID',
          width: 140,
          cell: (item: AuditEntry) => item.entityId,
        },
        {
          id: 'action',
          header: 'Action',
          cell: (item: AuditEntry) => item.action,
        },
        {
          id: 'timestamp',
          header: 'When',
          width: 120,
          cell: (item: AuditEntry) => item.timestamp ? relativeTime(item.timestamp) : '--',
        },
      ]}
      empty={
        <EmptyState
          icon="(i)"
          title="No activity yet"
          description="Activity from projects, test runs, and findings will appear here."
        />
      }
    />
  )
}
