import { useState, useEffect } from 'react'
import Table from '@cloudscape-design/components/table'
import Box from '@cloudscape-design/components/box'
import Badge from '@cloudscape-design/components/badge'
import Button from '@cloudscape-design/components/button'
import SpaceBetween from '@cloudscape-design/components/space-between'
import { listFindings, triggerComplexFix } from '../utils/api'
import { severityColor, relativeTime } from '../utils/formatters'
import EmptyState from './EmptyState'

interface Props {
  projectId: string
  runId?: string
  isAdmin: boolean
  currentRunId?: string
}

export default function FindingsView({ projectId, runId, isAdmin, currentRunId }: Props) {
  const [findings, setFindings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedItems, setSelectedItems] = useState<any[]>([])
  const [triggering, setTriggering] = useState(false)

  useEffect(() => {
    setLoading(true)
    listFindings(projectId, runId)
      .then(items => setFindings(items as any[]))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [projectId, runId])

  async function handleComplexFix() {
    const finding = selectedItems[0]
    if (!finding || !currentRunId) /* istanbul ignore else */ { return }
    setTriggering(true)
    try {
      await triggerComplexFix({ projectId, runId: currentRunId, findingId: finding.findingId })
    } catch {
      // ignore
    } finally {
      setTriggering(false)
    }
  }

  return (
    <Table
      loading={loading}
      loadingText="Loading findings..."
      items={findings}
      selectionType="single"
      selectedItems={selectedItems}
      onSelectionChange={({ detail }) => setSelectedItems(detail.selectedItems)}
      header={
        <SpaceBetween direction="horizontal" size="xs">
          <Box variant="h3">Findings</Box>
          {isAdmin && (
            <Button
              variant="primary"
              loading={triggering}
              disabled={selectedItems.length === 0 || !currentRunId}
              onClick={handleComplexFix}
            >
              Trigger Complex Fix
            </Button>
          )}
        </SpaceBetween>
      }
      columnDefinitions={[
        {
          id: 'severity',
          header: 'Severity',
          cell: (item: any) => (
            <Badge color={severityColor(item.severity) as any}>{item.severity}</Badge>
          ),
        },
        {
          id: 'type',
          header: 'Type',
          cell: (item: any) => item.type,
        },
        {
          id: 'title',
          header: 'Title',
          cell: (item: any) => item.title,
        },
        {
          id: 'autoFixable',
          header: 'Auto-fixable',
          cell: (item: any) => item.autoFixable ? 'Yes' : 'No',
        },
        {
          id: 'createdAt',
          header: 'Found',
          cell: (item: any) => item.createdAt ? relativeTime(item.createdAt) : '—',
        },
      ]}
      empty={
        <EmptyState
          icon="(!)"
          title="No findings"
          description="No test failures, coverage drops, or deprecations detected."
        />
      }
    />
  )
}
