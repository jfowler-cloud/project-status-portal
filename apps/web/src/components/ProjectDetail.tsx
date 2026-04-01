import { useState } from 'react'
import Tabs from '@cloudscape-design/components/tabs'
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs'
import FindingsView from './FindingsView'
import RunHistory from './RunHistory'
import { formatCoverage, statusLabel, relativeTime } from '../utils/formatters'
import type { Project, TestRun } from '../types'

interface Props {
  project: Project
  isAdmin: boolean
}

export default function ProjectDetail({ project, isAdmin }: Props) {
  const [selectedRun, setSelectedRun] = useState<TestRun | null>(null)

  return (
    <Tabs
      tabs={[
        {
          id: 'overview',
          label: 'Overview',
          content: (
            <KeyValuePairs
              columns={2}
              items={[
                { label: 'Project ID', value: project.projectId },
                { label: 'GitHub Repo', value: project.githubRepo },
                { label: 'Branch', value: project.branch ?? 'main' },
                { label: 'Priority', value: project.priority ?? 'medium' },
                { label: 'Last Status', value: statusLabel(project.lastRunStatus ?? 'UNKNOWN') },
                { label: 'Coverage', value: formatCoverage(project.lastCoverage) },
                { label: 'Last Run', value: project.lastRunAt ? relativeTime(project.lastRunAt) : '—' },
                { label: 'Highly Utilized', value: project.highlyUtilized ? 'Yes' : 'No' },
              ]}
            />
          ),
        },
        {
          id: 'findings',
          label: 'Findings',
          content: (
            <FindingsView
              projectId={project.projectId}
              runId={selectedRun?.runId}
              isAdmin={isAdmin}
              currentRunId={project.lastRunId}
            />
          ),
        },
        {
          id: 'history',
          label: 'Run History',
          content: (
            <RunHistory onSelectRun={setSelectedRun} />
          ),
        },
      ]}
    />
  )
}
