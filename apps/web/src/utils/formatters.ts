/**
 * Display helpers — status badges, severity colors, relative timestamps.
 */

export type StatusType = 'PASS' | 'FAIL' | 'RUNNING' | 'SETUP_FAILURE' | 'QUEUED' | 'IN_PROGRESS' | 'COMPLETED' | 'UNKNOWN'
export type SeverityType = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'

export function statusColor(status: StatusType): string {
  switch (status) {
    case 'PASS':
    case 'COMPLETED':
      return 'green'
    case 'FAIL':
    case 'SETUP_FAILURE':
      return 'red'
    case 'RUNNING':
    case 'IN_PROGRESS':
      return 'blue'
    case 'QUEUED':
      return 'grey'
    default:
      return 'grey'
  }
}

export function statusLabel(status: StatusType): string {
  switch (status) {
    case 'PASS': return 'Pass'
    case 'FAIL': return 'Fail'
    case 'RUNNING': return 'Running'
    case 'SETUP_FAILURE': return 'Setup Failure'
    case 'QUEUED': return 'Queued'
    case 'IN_PROGRESS': return 'In Progress'
    case 'COMPLETED': return 'Completed'
    default: return status
  }
}

export function severityColor(severity: SeverityType): string {
  switch (severity) {
    case 'CRITICAL': return 'red'
    case 'HIGH': return 'orange'
    case 'MEDIUM': return 'blue'
    case 'LOW': return 'grey'
    default: return 'grey'
  }
}

export function relativeTime(epochSeconds: number): string {
  const now = Date.now() / 1000
  const diff = now - epochSeconds
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

export function formatCoverage(pct: number | null | undefined): string {
  if (pct == null) return 'N/A'
  return `${pct.toFixed(1)}%`
}

export function coverageColor(pct: number | null | undefined): string {
  if (pct == null) return 'grey'
  if (pct >= 90) return 'green'
  if (pct >= 75) return 'blue'
  if (pct >= 50) return 'orange'
  return 'red'
}
