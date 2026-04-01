import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  statusColor, statusLabel, severityColor,
  relativeTime, formatCoverage, coverageColor,
} from '../utils/formatters'

describe('statusColor', () => {
  it('returns green for PASS', () => expect(statusColor('PASS')).toBe('green'))
  it('returns green for COMPLETED', () => expect(statusColor('COMPLETED')).toBe('green'))
  it('returns red for FAIL', () => expect(statusColor('FAIL')).toBe('red'))
  it('returns red for SETUP_FAILURE', () => expect(statusColor('SETUP_FAILURE')).toBe('red'))
  it('returns blue for RUNNING', () => expect(statusColor('RUNNING')).toBe('blue'))
  it('returns blue for IN_PROGRESS', () => expect(statusColor('IN_PROGRESS')).toBe('blue'))
  it('returns grey for QUEUED', () => expect(statusColor('QUEUED')).toBe('grey'))
  it('returns grey for UNKNOWN', () => expect(statusColor('UNKNOWN')).toBe('grey'))
})

describe('statusLabel', () => {
  it('returns Pass for PASS', () => expect(statusLabel('PASS')).toBe('Pass'))
  it('returns Fail for FAIL', () => expect(statusLabel('FAIL')).toBe('Fail'))
  it('returns Running for RUNNING', () => expect(statusLabel('RUNNING')).toBe('Running'))
  it('returns Queued for QUEUED', () => expect(statusLabel('QUEUED')).toBe('Queued'))
  it('returns In Progress for IN_PROGRESS', () => expect(statusLabel('IN_PROGRESS')).toBe('In Progress'))
  it('returns Completed for COMPLETED', () => expect(statusLabel('COMPLETED')).toBe('Completed'))
  it('returns Setup Failure for SETUP_FAILURE', () => expect(statusLabel('SETUP_FAILURE')).toBe('Setup Failure'))
  it('returns raw value for unknown', () => expect(statusLabel('CUSTOM' as any)).toBe('CUSTOM'))
})

describe('severityColor', () => {
  it('returns red for CRITICAL', () => expect(severityColor('CRITICAL')).toBe('red'))
  it('returns orange for HIGH', () => expect(severityColor('HIGH')).toBe('orange'))
  it('returns blue for MEDIUM', () => expect(severityColor('MEDIUM')).toBe('blue'))
  it('returns grey for LOW', () => expect(severityColor('LOW')).toBe('grey'))
  it('returns grey for unknown', () => expect(severityColor('UNKNOWN' as any)).toBe('grey'))
})

describe('relativeTime', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-04T12:00:00Z'))
  })
  it('returns just now for < 60s', () => {
    const now = Date.now() / 1000
    expect(relativeTime(now - 30)).toBe('just now')
  })
  it('returns Xm ago for < 1h', () => {
    const now = Date.now() / 1000
    expect(relativeTime(now - 300)).toBe('5m ago')
  })
  it('returns Xh ago for < 1d', () => {
    const now = Date.now() / 1000
    expect(relativeTime(now - 7200)).toBe('2h ago')
  })
  it('returns Xd ago for >= 1d', () => {
    const now = Date.now() / 1000
    expect(relativeTime(now - 172800)).toBe('2d ago')
  })
})

describe('formatCoverage', () => {
  it('returns N/A for null', () => expect(formatCoverage(null)).toBe('N/A'))
  it('returns N/A for undefined', () => expect(formatCoverage(undefined)).toBe('N/A'))
  it('formats number', () => expect(formatCoverage(87.5)).toBe('87.5%'))
})

describe('coverageColor', () => {
  it('returns grey for null', () => expect(coverageColor(null)).toBe('grey'))
  it('returns green for >= 90', () => expect(coverageColor(95)).toBe('green'))
  it('returns blue for >= 75', () => expect(coverageColor(80)).toBe('blue'))
  it('returns orange for >= 50', () => expect(coverageColor(60)).toBe('orange'))
  it('returns red for < 50', () => expect(coverageColor(40)).toBe('red'))
})
