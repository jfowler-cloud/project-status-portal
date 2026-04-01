import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock aws-amplify/auth
vi.mock('aws-amplify/auth', () => ({
  fetchAuthSession: vi.fn().mockResolvedValue({
    credentials: {
      accessKeyId: 'AKID',
      secretAccessKey: 'SAK',
      sessionToken: 'ST',
    },
  }),
}))

// Mock AWS SDK clients — must use function constructors (not arrow fns) for `new`
const mockSend = vi.fn()
vi.mock('@aws-sdk/client-dynamodb', () => ({
  DynamoDBClient: vi.fn().mockImplementation(function () { return {} }),
}))
vi.mock('@aws-sdk/lib-dynamodb', () => ({
  DynamoDBDocumentClient: { from: vi.fn().mockReturnValue({ send: mockSend }) },
  QueryCommand: vi.fn(),
  ScanCommand: vi.fn(),
  GetCommand: vi.fn(),
}))
vi.mock('@aws-sdk/client-lambda', () => ({
  LambdaClient: vi.fn().mockImplementation(function () { return { send: mockSend } }),
  InvokeCommand: vi.fn(),
}))

describe('api', () => {
  beforeEach(() => {
    mockSend.mockReset()
  })

  it('listProjects returns items', async () => {
    mockSend.mockResolvedValueOnce({ Items: [{ projectId: 'p1' }] })
    const { listProjects } = await import('../utils/api')
    const result = await listProjects()
    expect(result).toHaveLength(1)
  })

  it('listTestRuns returns sorted items', async () => {
    mockSend.mockResolvedValueOnce({
      Items: [
        { runId: 'r1', createdAt: 100 },
        { runId: 'r2', createdAt: 200 },
      ],
    })
    const { listTestRuns } = await import('../utils/api')
    const result = await listTestRuns() as any[]
    expect(result[0].runId).toBe('r2')
  })

  it('triggerRun invokes lambda', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, runId: 'r1' })),
    })
    const { triggerRun } = await import('../utils/api')
    const result = await triggerRun()
    expect((result as any).runId).toBe('r1')
  })

  it('invokeLambda throws on 4xx', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 400, error: 'Bad request' })),
    })
    const { triggerRun } = await import('../utils/api')
    await expect(triggerRun()).rejects.toThrow('Bad request')
  })

  it('listFindings returns findings array', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, findings: [{ findingId: 'f1' }] })),
    })
    const { listFindings } = await import('../utils/api')
    const result = await listFindings('p1')
    expect(result).toHaveLength(1)
  })

  it('getComplexFixRun returns item', async () => {
    mockSend.mockResolvedValueOnce({ Item: { fixRunId: 'fix-1' } })
    const { getComplexFixRun } = await import('../utils/api')
    const result = await getComplexFixRun('fix-1')
    expect((result as any).fixRunId).toBe('fix-1')
  })

  it('getComplexFixRun returns null when not found', async () => {
    mockSend.mockResolvedValueOnce({})
    const { getComplexFixRun } = await import('../utils/api')
    const result = await getComplexFixRun('nonexistent')
    expect(result).toBeNull()
  })

  it('listProjectRuns returns items for runId', async () => {
    mockSend.mockResolvedValueOnce({ Items: [{ runId: 'r1', projectId: 'p1' }] })
    const { listProjectRuns } = await import('../utils/api')
    const result = await listProjectRuns('r1') as any[]
    expect(result).toHaveLength(1)
    expect(result[0].projectId).toBe('p1')
  })

  it('listProjectRuns returns empty array when no items', async () => {
    mockSend.mockResolvedValueOnce({})
    const { listProjectRuns } = await import('../utils/api')
    const result = await listProjectRuns('r1')
    expect(result).toHaveLength(0)
  })

  it('getRunStatus invokes lambda', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, run: { status: 'RUNNING' } })),
    })
    const { getRunStatus } = await import('../utils/api')
    const result = await getRunStatus('run-1') as any
    expect(result.run.status).toBe('RUNNING')
  })

  it('triggerComplexFix invokes lambda', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, fixRunId: 'fix-1' })),
    })
    const { triggerComplexFix } = await import('../utils/api')
    const result = await triggerComplexFix({ projectId: 'p1', runId: 'r1', findingId: 'f1' }) as any
    expect(result.fixRunId).toBe('fix-1')
  })

  it('listFindings returns empty array when findings missing', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200 })),
    })
    const { listFindings } = await import('../utils/api')
    const result = await listFindings('p1')
    expect(result).toHaveLength(0)
  })

  it('listProjects returns empty array when no items', async () => {
    mockSend.mockResolvedValueOnce({})
    const { listProjects } = await import('../utils/api')
    const result = await listProjects()
    expect(result).toHaveLength(0)
  })

  it('listTestRuns returns empty array when no items', async () => {
    mockSend.mockResolvedValueOnce({})
    const { listTestRuns } = await import('../utils/api')
    const result = await listTestRuns()
    expect(result).toHaveLength(0)
  })

  it('invokeLambda throws with default message when no error field', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 500 })),
    })
    const { triggerRun } = await import('../utils/api')
    await expect(triggerRun()).rejects.toThrow('Lambda invocation failed')
  })

  it('triggerRunForProject invokes lambda with projectId', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, runId: 'r2' })),
    })
    const { triggerRunForProject } = await import('../utils/api')
    const result = await triggerRunForProject('p1') as any
    expect(result.runId).toBe('r2')
  })

  it('getConfig returns config object', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, config: { slackEnabled: true } })),
    })
    const { getConfig } = await import('../utils/api')
    const result = await getConfig() as any
    expect(result.slackEnabled).toBe(true)
  })

  it('updateConfig returns updated config', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, config: { slackEnabled: false } })),
    })
    const { updateConfig } = await import('../utils/api')
    const result = await updateConfig({ slackEnabled: false }) as any
    expect(result.slackEnabled).toBe(false)
  })

  it('createProject returns created project', async () => {
    const proj = { projectId: 'p1', name: 'Test', githubRepo: 'o/r' }
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, project: proj })),
    })
    const { createProject } = await import('../utils/api')
    const result = await createProject(proj) as any
    expect(result.projectId).toBe('p1')
  })

  it('updateProject returns updated project', async () => {
    const proj = { projectId: 'p1', name: 'Renamed' }
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, project: proj })),
    })
    const { updateProject } = await import('../utils/api')
    const result = await updateProject(proj) as any
    expect(result.name).toBe('Renamed')
  })

  it('deleteProject resolves without returning a value', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, projectId: 'p1' })),
    })
    const { deleteProject } = await import('../utils/api')
    await expect(deleteProject('p1')).resolves.toBeUndefined()
  })

  it('toggleProject returns updated project', async () => {
    const proj = { projectId: 'p1', disabled: true }
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 200, project: proj })),
    })
    const { toggleProject } = await import('../utils/api')
    const result = await toggleProject('p1', true) as any
    expect(result.disabled).toBe(true)
  })

  it('createProject throws on lambda error', async () => {
    mockSend.mockResolvedValueOnce({
      Payload: new TextEncoder().encode(JSON.stringify({ statusCode: 400, error: 'Missing fields' })),
    })
    const { createProject } = await import('../utils/api')
    await expect(createProject({})).rejects.toThrow('Missing fields')
  })
})
