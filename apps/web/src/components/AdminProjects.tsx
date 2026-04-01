import { useState, useEffect, useCallback } from 'react'
import Tabs from '@cloudscape-design/components/tabs'
import Table from '@cloudscape-design/components/table'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Header from '@cloudscape-design/components/header'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Badge from '@cloudscape-design/components/badge'
import Modal from '@cloudscape-design/components/modal'
import FormField from '@cloudscape-design/components/form-field'
import Input from '@cloudscape-design/components/input'
import Select from '@cloudscape-design/components/select'
import Toggle from '@cloudscape-design/components/toggle'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import Alert from '@cloudscape-design/components/alert'
import { listProjects, createProject, updateProject, deleteProject, toggleProject, getConfig, updateConfig } from '../utils/api'
import { formatCoverage, relativeTime } from '../utils/formatters'
import EmptyState from './EmptyState'

const PRIORITY_OPTIONS = [
  { label: 'High', value: 'high' },
  { label: 'Medium', value: 'medium' },
  { label: 'Low', value: 'low' },
]

const EMPTY_PROJECT = {
  projectId: '', name: '', githubRepo: '', branch: 'main',
  priority: 'medium', highlyUtilized: false,
  testCommands: { backend: '', frontend: '', e2e: '' },
  coverageDropThresholdPercent: 5,
}

export default function AdminProjects() {
  return (
    <Tabs
      tabs={[
        { id: 'projects', label: 'Projects', content: <ProjectsTab /> },
        { id: 'settings', label: 'Settings', content: <SettingsTab /> },
      ]}
    />
  )
}

// ── Projects Tab ──────────────────────────────────────────────────────────────

function ProjectsTab() {
  const [projects, setProjects] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedItems, setSelectedItems] = useState<any[]>([])
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null)
  const [form, setForm] = useState<any>(EMPTY_PROJECT)
  const [saving, setSaving] = useState(false)
  const [toggling, setToggling] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    listProjects()
      .then(items => setProjects(items as any[]))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [load])

  const selected = selectedItems[0]

  function openCreate() {
    setForm({ ...EMPTY_PROJECT })
    setError(null)
    setModalMode('create')
  }

  function openEdit() {
    if (!selected) return
    setForm({
      projectId: selected.projectId,
      name: selected.name,
      githubRepo: selected.githubRepo,
      branch: selected.branch ?? 'main',
      priority: selected.priority ?? 'medium',
      highlyUtilized: selected.highlyUtilized ?? false,
      testCommands: { backend: '', frontend: '', e2e: '', ...selected.testCommands },
      coverageDropThresholdPercent: selected.coverageDropThresholdPercent ?? 5,
    })
    setError(null)
    setModalMode('edit')
  }

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      const payload = {
        ...form,
        testCommands: {
          backend: form.testCommands.backend || null,
          frontend: form.testCommands.frontend || null,
          e2e: form.testCommands.e2e || null,
        },
      }
      if (modalMode === 'create') await createProject(payload)
      else await updateProject(payload)
      setModalMode(null)
      load()
    } catch (e: any) {
      setError(e.message ?? 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!selected) return
    setDeleting(true)
    try {
      await deleteProject(selected.projectId)
      setSelectedItems([])
      load()
    } catch (e: any) {
      setError(e.message ?? 'Delete failed')
    } finally {
      setDeleting(false)
    }
  }

  async function handleToggle(item: any) {
    setToggling(item.projectId)
    try {
      await toggleProject(item.projectId, !item.disabled)
      load()
    } finally {
      setToggling(null)
    }
  }

  return (
    <>
      <Table
        loading={loading}
        loadingText="Loading projects..."
        items={projects}
        selectionType="single"
        selectedItems={selectedItems}
        onSelectionChange={({ detail }) => setSelectedItems(detail.selectedItems)}
        header={
          <Header
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={load} iconName="refresh" variant="icon" ariaLabel="Refresh" />
                <Button disabled={!selected} loading={deleting} onClick={handleDelete}>Delete</Button>
                <Button disabled={!selected} onClick={openEdit}>Edit</Button>
                <Button variant="primary" onClick={openCreate}>Add Project</Button>
              </SpaceBetween>
            }
          >
            Projects
          </Header>
        }
        columnDefinitions={[
          { id: 'projectId', header: 'ID', cell: (item: any) => item.projectId },
          { id: 'name', header: 'Name', cell: (item: any) => item.name },
          { id: 'githubRepo', header: 'Repo', cell: (item: any) => item.githubRepo },
          { id: 'branch', header: 'Branch', cell: (item: any) => item.branch ?? 'main' },
          {
            id: 'priority', header: 'Priority',
            cell: (item: any) => (
              <Badge color={item.priority === 'high' ? 'red' : item.priority === 'medium' ? 'blue' : 'grey'}>
                {item.priority}
              </Badge>
            ),
          },
          { id: 'coverage', header: 'Coverage', cell: (item: any) => formatCoverage(item.lastCoverage) },
          {
            id: 'enabled', header: 'Status',
            cell: (item: any) => (
              <StatusIndicator type={item.disabled ? 'error' : 'success'}>
                {item.disabled ? 'Disabled' : 'Active'}
              </StatusIndicator>
            ),
          },
          { id: 'setupFailures', header: 'Setup Failures', cell: (item: any) => item.consecutiveSetupFailures ?? 0 },
          { id: 'lastRun', header: 'Last Run', cell: (item: any) => item.lastRunAt ? relativeTime(item.lastRunAt) : '—' },
          {
            id: 'toggle', header: '', width: 100, minWidth: 100,
            cell: (item: any) => (
              <Button
                variant="inline-link"
                loading={toggling === item.projectId}
                onClick={() => handleToggle(item)}
              >
                {item.disabled ? 'Enable' : 'Disable'}
              </Button>
            ),
          },
        ]}
        empty={
          <EmptyState
            icon="[+]"
            title="No projects"
            description="Click 'Add Project' to start monitoring a repository."
          />
        }
      />

      <Modal
        visible={modalMode !== null}
        onDismiss={() => setModalMode(null)}
        header={modalMode === 'create' ? 'Add Project' : 'Edit Project'}
        footer={
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={() => setModalMode(null)}>Cancel</Button>
            <Button variant="primary" loading={saving} onClick={handleSave}>Save</Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="m">
          {error && <Alert type="error">{error}</Alert>}
          <ColumnLayout columns={2}>
            <FormField label="Project ID">
              <Input
                value={form.projectId}
                disabled={modalMode === 'edit'}
                onChange={({ detail }) => setForm((f: any) => ({ ...f, projectId: detail.value }))}
                placeholder="my-project"
              />
            </FormField>
            <FormField label="Name">
              <Input
                value={form.name}
                onChange={({ detail }) => setForm((f: any) => ({ ...f, name: detail.value }))}
                placeholder="My Project"
              />
            </FormField>
            <FormField label="GitHub Repo">
              <Input
                value={form.githubRepo}
                onChange={({ detail }) => setForm((f: any) => ({ ...f, githubRepo: detail.value }))}
                placeholder="org/repo"
              />
            </FormField>
            <FormField label="Branch">
              <Input
                value={form.branch}
                onChange={({ detail }) => setForm((f: any) => ({ ...f, branch: detail.value }))}
                placeholder="main"
              />
            </FormField>
            <FormField label="Priority">
              <Select
                selectedOption={PRIORITY_OPTIONS.find(o => o.value === form.priority) ?? PRIORITY_OPTIONS[1]}
                options={PRIORITY_OPTIONS}
                onChange={({ detail }) => setForm((f: any) => ({ ...f, priority: detail.selectedOption.value }))}
              />
            </FormField>
            <FormField label="Coverage Drop Threshold (%)">
              <Input
                type="number"
                value={String(form.coverageDropThresholdPercent)}
                onChange={({ detail }) => setForm((f: any) => ({ ...f, coverageDropThresholdPercent: Number(detail.value) }))}
              />
            </FormField>
          </ColumnLayout>
          <FormField label="Highly Utilized">
            <Toggle
              checked={form.highlyUtilized}
              onChange={({ detail }) => setForm((f: any) => ({ ...f, highlyUtilized: detail.checked }))}
            >
              Auto-fix only runs on highly utilized projects
            </Toggle>
          </FormField>
          <FormField label="Backend Test Command">
            <Input
              value={form.testCommands.backend ?? ''}
              onChange={({ detail }) => setForm((f: any) => ({ ...f, testCommands: { ...f.testCommands, backend: detail.value } }))}
              placeholder="cd apps/agents && uv run pytest ..."
            />
          </FormField>
          <FormField label="Frontend Test Command">
            <Input
              value={form.testCommands.frontend ?? ''}
              onChange={({ detail }) => setForm((f: any) => ({ ...f, testCommands: { ...f.testCommands, frontend: detail.value } }))}
              placeholder="cd apps/web && npm run test:coverage"
            />
          </FormField>
          <FormField label="E2E Test Command">
            <Input
              value={form.testCommands.e2e ?? ''}
              onChange={({ detail }) => setForm((f: any) => ({ ...f, testCommands: { ...f.testCommands, e2e: detail.value } }))}
              placeholder="cd apps/web && npm run test:e2e"
            />
          </FormField>
        </SpaceBetween>
      </Modal>
    </>
  )
}

// ── Settings Tab ──────────────────────────────────────────────────────────────

function SettingsTab() {
  const [config, setConfig] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getConfig()
      .then(c => setConfig(c))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  async function handleSave() {
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      const updates = {
        schedules: config.schedules,
        slack: config.slack,
        github: config.github,
        findings: config.findings,
      }
      const updated = await updateConfig(updates)
      setConfig(updated)
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (e: any) {
      setError(e.message ?? 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Box>Loading settings...</Box>
  if (!config) return <Box color="text-status-error">Could not load settings. Run seed first.</Box>

  return (
    <SpaceBetween size="l">
      {error && <Alert type="error">{error}</Alert>}
      {saved && <Alert type="success">Settings saved.</Alert>}

      <Container header={<Header>Findings</Header>}>
        <ColumnLayout columns={2}>
          <FormField label="Coverage Drop Threshold (%)">
            <Input
              type="number"
              value={String(config.findings?.coverageDropThresholdPercent ?? 5)}
              onChange={({ detail }) => setConfig((c: any) => ({
                ...c, findings: { ...c.findings, coverageDropThresholdPercent: Number(detail.value) }
              }))}
            />
          </FormField>
          <FormField label="Auto-fix Severities (comma-separated)">
            <Input
              value={(config.findings?.autoFixSeverities ?? []).join(', ')}
              onChange={({ detail }) => setConfig((c: any) => ({
                ...c, findings: { ...c.findings, autoFixSeverities: detail.value.split(',').map((s: string) => s.trim()).filter(Boolean) }
              }))}
              placeholder="CRITICAL, HIGH"
            />
          </FormField>
          <FormField label="Require Highly Utilized for Auto-fix">
            <Toggle
              checked={config.findings?.requireHighlyUtilized ?? true}
              onChange={({ detail }) => setConfig((c: any) => ({
                ...c, findings: { ...c.findings, requireHighlyUtilized: detail.checked }
              }))}
            >
              Only auto-fix highly utilized projects
            </Toggle>
          </FormField>
        </ColumnLayout>
      </Container>

      <Container header={<Header>Schedule</Header>}>
        <FormField label="Daily Check (cron expression)">
          <Input
            value={config.schedules?.dailyCheck ?? ''}
            onChange={({ detail }) => setConfig((c: any) => ({
              ...c, schedules: { ...c.schedules, dailyCheck: detail.value }
            }))}
            placeholder="cron(0 9 * * ? *)"
          />
        </FormField>
      </Container>

      <Container header={<Header>GitHub</Header>}>
        <ColumnLayout columns={2}>
          <FormField label="Token Secret Name">
            <Input
              value={config.github?.tokenSecretName ?? ''}
              onChange={({ detail }) => setConfig((c: any) => ({
                ...c, github: { ...c.github, tokenSecretName: detail.value }
              }))}
            />
          </FormField>
          <FormField label="PR Target Branch">
            <Input
              value={config.github?.prTargetBranch ?? 'main'}
              onChange={({ detail }) => setConfig((c: any) => ({
                ...c, github: { ...c.github, prTargetBranch: detail.value }
              }))}
            />
          </FormField>
          <FormField label="Draft PRs">
            <Toggle
              checked={config.github?.prDraft ?? true}
              onChange={({ detail }) => setConfig((c: any) => ({
                ...c, github: { ...c.github, prDraft: detail.checked }
              }))}
            >
              Open fix PRs as drafts
            </Toggle>
          </FormField>
        </ColumnLayout>
      </Container>

      <Container header={<Header>Slack</Header>}>
        <FormField label="Webhook Parameter Name (SSM)">
          <Input
            value={config.slack?.webhookParameterName ?? ''}
            onChange={({ detail }) => setConfig((c: any) => ({
              ...c, slack: { ...c.slack, webhookParameterName: detail.value }
            }))}
          />
        </FormField>
      </Container>

      <Button variant="primary" loading={saving} onClick={handleSave}>Save Settings</Button>
    </SpaceBetween>
  )
}
