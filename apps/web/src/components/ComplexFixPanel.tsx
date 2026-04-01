import { useState, useEffect } from 'react'
import Box from '@cloudscape-design/components/box'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs'
import { getComplexFixRun } from '../utils/api'
import { statusColor, statusLabel, relativeTime } from '../utils/formatters'
import type { ComplexFixRun } from '../types'

interface Props {
  fixRunId: string
}

export default function ComplexFixPanel({ fixRunId }: Props) {
  const [fixRun, setFixRun] = useState<ComplexFixRun | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    function poll() {
      getComplexFixRun(fixRunId)
        .then(data => {
          if (cancelled) return /* istanbul ignore next */
          setFixRun(data as ComplexFixRun | null)
          setLoading(false)
          const status = (data as ComplexFixRun | null)?.status
          if (status === 'IN_PROGRESS' || status === 'QUEUED') {
            setTimeout(poll, 10_000)
          }
        })
        .catch(e => {
          if (!cancelled) {
            console.error(e)
            setLoading(false)
          }
        })
    }
    poll()
    return () => { cancelled = true }
  }, [fixRunId])

  if (loading) return <Box>Loading complex fix run...</Box>
  if (!fixRun) return <Box>Fix run not found</Box>

  return (
    <SpaceBetween size="m">
      <StatusIndicator type={statusColor(fixRun.status) as any}>
        {statusLabel(fixRun.status)}
      </StatusIndicator>
      <KeyValuePairs
        columns={2}
        items={[
          { label: 'Fix Run ID', value: fixRun.fixRunId?.slice(0, 8) + '...' },
          { label: 'Agent Type', value: fixRun.agentType ?? 'complex' },
          { label: 'Started', value: fixRun.startedAt ? relativeTime(fixRun.startedAt) : '—' },
          { label: 'Completed', value: fixRun.completedAt ? relativeTime(fixRun.completedAt) : '—' },
        ]}
      />
      {fixRun.result && (
        <Box>
          <Box variant="h4">Result</Box>
          <Box variant="code">{fixRun.result}</Box>
        </Box>
      )}
    </SpaceBetween>
  )
}
