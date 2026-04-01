import { useState, useEffect, useCallback } from 'react'
import Table from '@cloudscape-design/components/table'
import Button from '@cloudscape-design/components/button'
import Header from '@cloudscape-design/components/header'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import { listTestRuns } from '../utils/api'
import { statusColor, statusLabel, formatCoverage, relativeTime } from '../utils/formatters'
import EmptyState from './EmptyState'

interface Props {
  onSelectRun: (run: any) => void
  refreshTrigger?: number
}

export default function RunHistory({ onSelectRun, refreshTrigger }: Props) {
  const [runs, setRuns] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedItems, setSelectedItems] = useState<any[]>([])

  const fetchRuns = useCallback(() => {
    setLoading(true)
    listTestRuns()
      .then(items => setRuns(items as any[]))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  // Fetch on mount, on manual refresh trigger, and poll while any run is RUNNING
  useEffect(() => {
    fetchRuns()
  }, [fetchRuns, refreshTrigger])

  useEffect(() => {
    const hasRunning = runs.some(r => r.status === 'RUNNING' || r.status === 'IN_PROGRESS')
    if (!hasRunning) return
    const interval = setInterval(fetchRuns, 10000)
    return () => clearInterval(interval)
  }, [runs, fetchRuns])

  return (
    <Table
      loading={loading}
      loadingText="Loading runs..."
      items={runs}
      selectionType="single"
      selectedItems={selectedItems}
      onSelectionChange={/* istanbul ignore next */ ({ detail }) => {
        setSelectedItems(detail.selectedItems)
        onSelectRun(detail.selectedItems[0] ?? null)
      }}
      header={
        <Header
          actions={
            <Button iconName="refresh" variant="icon" onClick={fetchRuns} loading={loading} ariaLabel="Refresh" />
          }
        >
          Run History
        </Header>
      }
      columnDefinitions={[
        {
          id: 'runId',
          header: 'Run ID',
          cell: (item: any) => item.runId?.slice(0, 8) + '...',
        },
        {
          id: 'status',
          header: 'Status',
          cell: (item: any) => (
            <StatusIndicator type={statusColor(item.status) as any}>
              {statusLabel(item.status)}
            </StatusIndicator>
          ),
        },
        {
          id: 'coverage',
          header: 'Avg Coverage',
          cell: (item: any) => formatCoverage(item.avgCoverage),
        },
        {
          id: 'projects',
          header: 'Projects',
          cell: (item: any) => {
            const s = item.summary
            return s ? `${s.passed}/${s.total} passed` : '—'
          },
        },
        {
          id: 'triggeredBy',
          header: 'Triggered By',
          cell: (item: any) => item.triggeredBy ?? '—',
        },
        {
          id: 'createdAt',
          header: 'Started',
          cell: (item: any) => item.createdAt ? relativeTime(item.createdAt) : '—',
        },
      ]}
      empty={
        <EmptyState
          icon="[>]"
          title="No runs yet"
          description="Trigger a test run from the Dashboard or wait for the daily schedule."
        />
      }
    />
  )
}
