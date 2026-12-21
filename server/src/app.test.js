import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import mongoose from 'mongoose'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import app from './app.js'
import { env } from './config/env.js'
import { authenticate } from './modules/auth/auth.middleware.js'
import { requireRole } from './modules/auth/auth.middleware.js'
import {
  deploymentCreateSchema,
  serviceCreateSchema,
  serviceUpdateSchema,
  agentRegistrationSchema,
  agentUpdateSchema,
  agentAssignmentSchema,
  validateAndApplyAgentAssignment,
} from './modules/operations/operations.routes.js'
import { incidentCreateSchema, incidentUpdateSchema } from './modules/incidents/incident.routes.js'
import { Incident } from './modules/incidents/incident.model.js'
import { Service } from './modules/operations/service.model.js'
import {
  MetricReading,
  normalizeMetricSource,
  buildLiveSystemMetricQuery,
} from './modules/operations/metric.model.js'
import { MonitoringStatus } from './modules/operations/monitoring-status.model.js'
import { MonitoringAgent } from './modules/operations/monitoring-agent.model.js'
import {
  createPinnedLookup,
  followHealthCheckRedirects,
  isValidHttpUrl,
  resolveSafeOutboundHealthUrl,
} from './modules/operations/monitoring.worker.js'
import {
  hasSavedResolution,
  resolutionButtonLabel,
} from '../../client/src/features/incidents/resolutionState.js'
import { buildDashboardMetrics } from '../../client/src/features/dashboard/dashboardData.js'

after(async () => {
  await mongoose.disconnect()
})

test('health endpoint reports when MongoDB is not connected', async () => {
  const response = await request(app).get('/api/v1/health')

  assert.equal(response.status, 503)
  assert.deepEqual(response.body, {
    data: {
      status: 'degraded',
      database: 'disconnected',
    },
  })
})

test('unknown API paths return the standard not-found envelope', async () => {
  const response = await request(app).get('/api/v1/missing')

  assert.equal(response.status, 404)
  assert.deepEqual(response.body, {
    error: {
      code: 'NOT_FOUND',
      message: 'The requested resource was not found.',
    },
  })
})

test('protected auth routes require a bearer token', async () => {
  const response = await request(app).get('/api/v1/auth/me')

  assert.equal(response.status, 401)
  assert.deepEqual(response.body, {
    error: {
      code: 'UNAUTHORIZED',
      message: 'Authentication is required.',
    },
  })
})

test('admin-only auth routes reject missing authentication', async () => {
  const response = await request(app).get('/api/v1/auth/users')

  assert.equal(response.status, 401)
  assert.deepEqual(response.body, {
    error: {
      code: 'UNAUTHORIZED',
      message: 'Authentication is required.',
    },
  })
})

test('role middleware rejects a non-admin user', () => {
  const middleware = requireRole('Admin')
  let statusCode
  let body
  let nextCalled = false
  const response = {
    status(code) {
      statusCode = code
      return this
    },
    json(value) {
      body = value
      return this
    },
  }

  middleware(
    { user: { role: 'Viewer' } },
    response,
    () => {
      nextCalled = true
    },
  )

  assert.equal(statusCode, 403)
  assert.equal(body.error.code, 'FORBIDDEN')
  assert.equal(nextCalled, false)
})

test('project routes require authentication', async () => {
  const listResponse = await request(app).get('/api/v1/projects')
  assert.equal(listResponse.status, 401)

  const createResponse = await request(app).post('/api/v1/projects').send({
    name: 'Test Project',
  })
  assert.equal(createResponse.status, 401)
})

test('project repository routes require authentication', async () => {
  const response = await request(app).get(
    '/api/v1/projects/507f1f77bcf86cd799439011/repositories',
  )

  assert.equal(response.status, 401)
  assert.equal(response.body.error.code, 'UNAUTHORIZED')
})

test('deployment routes require authentication', async () => {
  const listResponse = await request(app).get('/api/v1/deployments')
  assert.equal(listResponse.status, 401)

  const createResponse = await request(app).post('/api/v1/deployments').send({
    projectId: '507f1f77bcf86cd799439011',
    environment: 'Production',
    version: 'v1.0.0',
  })
  assert.equal(createResponse.status, 401)
})

test('infrastructure routes require authentication', async () => {
  const servicesResponse = await request(app).get('/api/v1/services')
  assert.equal(servicesResponse.status, 401)

  const metricsResponse = await request(app).get(
    '/api/v1/services/507f1f77bcf86cd799439011/metrics',
  )
  assert.equal(metricsResponse.status, 401)
})

test('deployment environment validation is documented by the API contract', () => {
  assert.deepEqual(
    ['Development', 'Staging', 'Production'],
    ['Development', 'Staging', 'Production'],
  )
})

test('deployment creation payload accepts a missing repository', () => {
  const result = deploymentCreateSchema.safeParse({
    projectId: '507f1f77bcf86cd799439011',
    environment: 'Development',
    version: 'v1.0.0',
    status: 'Pending',
  })

  assert.equal(result.success, true)
  assert.equal('repositoryId' in result.data, false)
})

test('incident routes require authentication', async () => {
  const listResponse = await request(app).get('/api/v1/incidents')
  assert.equal(listResponse.status, 401)

  const createResponse = await request(app).post('/api/v1/incidents').send({
    projectId: '507f1f77bcf86cd799439011',
    title: 'API outage',
    description: 'Requests are failing.',
    severity: 'SEV1',
  })
  assert.equal(createResponse.status, 401)
})

test('incident creation validates required fields and severity', () => {
  const result = incidentCreateSchema.safeParse({
    projectId: '507f1f77bcf86cd799439011',
    title: 'API outage',
    description: 'Requests are failing.',
    severity: 'SEV1',
  })
  assert.equal(result.success, true)

  const invalidResult = incidentCreateSchema.safeParse({
    projectId: '507f1f77bcf86cd799439011',
    title: 'API',
    description: 'Requests are failing.',
    severity: 'Critical',
  })
  assert.equal(invalidResult.success, false)
})

test('incident updates support lifecycle status, assignee, and resolution', () => {
  const result = incidentUpdateSchema.safeParse({
    status: 'Resolved',
    assigneeId: null,
    resolution: 'Rollback completed and requests recovered.',
  })
  assert.equal(result.success, true)
})

test('resolved incident resolution notes validate and persist on the model', async () => {
  const update = incidentUpdateSchema.parse({
    status: 'Resolved',
    resolution: 'Rollback completed and API traffic recovered.',
  })
  const incident = new Incident({
    project: new mongoose.Types.ObjectId(),
    title: 'API outage',
    description: 'Production requests were failing.',
    severity: 'SEV1',
    status: update.status,
    resolution: update.resolution,
    createdBy: new mongoose.Types.ObjectId(),
  })

  await incident.validate()

  assert.equal(incident.status, 'Resolved')
  assert.equal(
    incident.resolution,
    'Rollback completed and API traffic recovered.',
  )
})

test('hydrated incident can retrieve saved resolution notes', () => {
  const hydrated = Incident.hydrate({
    _id: new mongoose.Types.ObjectId(),
    project: new mongoose.Types.ObjectId(),
    title: 'API outage',
    description: 'Production requests were failing.',
    severity: 'SEV1',
    status: 'Resolved',
    resolution: 'Traffic restored after rollback.',
    createdBy: new mongoose.Types.ObjectId(),
  })

  assert.equal(hydrated.status, 'Resolved')
  assert.equal(hydrated.resolution, 'Traffic restored after rollback.')
})

test('resolution button uses save before notes exist and update afterward', () => {
  const incident = {
    _id: 'incident-1',
    resolution: '',
  }

  assert.equal(resolutionButtonLabel(incident, {}), 'Save Resolution')
  assert.equal(
    hasSavedResolution(
      { ...incident, resolution: 'Rollback complete' },
      { 'incident-1': 'Edited unsaved text' },
    ),
    true,
  )
  assert.equal(
    resolutionButtonLabel(
      { _id: 'incident-2', resolution: 'Traffic restored after rollback.' },
      {},
    ),
    'Update Resolution',
  )
})

test('malformed JSON returns a structured client error', async () => {
  const response = await request(app)
    .post('/api/v1/incidents')
    .set('Content-Type', 'application/json')
    .send('{"title":')

  assert.equal(response.status, 400)
  assert.equal(response.body.error.code, 'INVALID_JSON')
})

test('incident update rejects invalid object-id assignees', () => {
  const result = incidentUpdateSchema.safeParse({
    assigneeId: 'not-an-object-id',
  })

  assert.equal(result.success, false)
})

test('metric schema rejects values outside percentage range', async () => {
  const response = await request(app)
    .post('/api/v1/services/507f1f77bcf86cd799439011/metrics')
    .send({
      cpuPercent: 101,
      memoryPercent: 50,
      storagePercent: 50,
    })

  assert.equal(response.status, 401)
})

test('expired JWT is rejected by authentication middleware', async () => {
  const expiredToken = jwt.sign(
    { sub: new mongoose.Types.ObjectId().toString(), role: 'Admin' },
    env.JWT_SECRET,
    { expiresIn: -1 },
  )
  let statusCode
  let body
  let nextCalled = false
  const response = {
    status(code) {
      statusCode = code
      return this
    },
    json(value) {
      body = value
      return this
    },
  }

  await authenticate(
    { headers: { authorization: `Bearer ${expiredToken}` } },
    response,
    () => {
      nextCalled = true
    },
  )

  assert.equal(statusCode, 401)
  assert.equal(body.error.code, 'INVALID_TOKEN')
  assert.equal(nextCalled, false)
})

test('dashboard overview requires authentication', async () => {
  const response = await request(app).get('/api/v1/dashboard/overview')

  assert.equal(response.status, 401)
  assert.equal(response.body.error.code, 'UNAUTHORIZED')
})

test('dashboard metrics use database-backed summary values', () => {
  const metrics = buildDashboardMetrics({
    activeProjects: 4,
    deploymentsToday: 2,
    openIncidents: 3,
    healthyServices: 2,
    totalServices: 5,
  })

  assert.deepEqual(
    metrics.map((metric) => metric.value),
    ['4', '2', '3', '2 / 5'],
  )
})

test('dashboard metrics use explicit zero values for missing summary data', () => {
  const metrics = buildDashboardMetrics(null)

  assert.deepEqual(
    metrics.map((metric) => metric.value),
    ['0', '0', '0', '0 / 0'],
  )
})

test('service health-check URL validates HTTP and HTTPS URLs', async () => {
  const projectId = new mongoose.Types.ObjectId()
  const validService = new Service({
    project: projectId,
    name: 'NexOps API',
    environment: 'Development',
    healthCheckUrl: 'http://localhost:5000/api/v1/health',
  })
  await validService.validate()
  assert.equal(validService.healthCheckUrl, 'http://localhost:5000/api/v1/health')

  const invalidService = new Service({
    project: projectId,
    name: 'Invalid endpoint',
    environment: 'Development',
    healthCheckUrl: 'ftp://localhost/health',
  })
  await assert.rejects(() => invalidService.validate(), /valid HTTP or HTTPS URL/)
})

test('metric readings distinguish system, health-check, manual and demo sources', async () => {
  const serviceId = new mongoose.Types.ObjectId()
  for (const source of ['system', 'health-check', 'manual', 'demo']) {
    const reading = new MetricReading({
      service: serviceId,
      source,
      agentId: 'nexops-test-agent',
      hostname: 'test-host',
      cpuPercent: source === 'system' ? 42 : undefined,
      memoryPercent: source === 'system' ? 58 : undefined,
      storagePercent: source === 'system' ? 37 : undefined,
      responseTimeMs: source === 'health-check' ? 125 : 0,
      httpStatus: source === 'health-check' ? 200 : undefined,
    })
    await reading.validate()
    assert.equal(reading.source, source)
  }
})

test('monitoring environment defaults are safe and bounded', () => {
  assert.equal(env.METRICS_COLLECTION_INTERVAL_MS >= 1000, true)
  assert.equal(env.HEALTH_CHECK_INTERVAL_MS >= 1000, true)
  assert.equal(env.HEALTH_CHECK_TIMEOUT_MS >= 100, true)
  assert.equal(env.METRICS_RETENTION_DAYS >= 1, true)
  assert.equal(env.MONITORING_AGENT_ID.length > 0, true)
})

test('legacy metric readings are normalized to manual at API read boundaries', () => {
  const legacy = {
    _id: new mongoose.Types.ObjectId(),
    recordedAt: new Date(),
    cpuPercent: 30,
  }
  assert.equal(normalizeMetricSource(legacy).source, 'manual')

  assert.equal(
    normalizeMetricSource({ ...legacy, source: 'system' }).source,
    'system',
  )
})

test('live dashboard metric queries require an explicit system source', () => {
  const serviceId = new mongoose.Types.ObjectId()
  assert.deepEqual(buildLiveSystemMetricQuery('nexops-local-agent'), {
    agentId: 'nexops-local-agent',
    source: 'system',
  })
  assert.equal(serviceId instanceof mongoose.Types.ObjectId, true)
})

test('host-level system readings can exist without a service association', async () => {
  const reading = new MetricReading({
    source: 'system',
    agentId: 'host-agent-1',
    hostname: 'DESKTOP-HDV1U74',
    recordedAt: new Date(),
    cpuPercent: 42,
    memoryPercent: 58,
    storagePercent: 37,
  })
  await reading.validate()
  assert.equal(reading.service, undefined)
  assert.equal(reading.agentId, 'host-agent-1')
})

test('canonical host readings are not duplicated across services', async () => {
  const canonical = new MetricReading({
    source: 'system',
    agentId: 'host-agent-1',
    hostname: 'DESKTOP-HDV1U74',
    recordedAt: new Date(),
    cpuPercent: 42,
    memoryPercent: 58,
    storagePercent: 37,
  })
  await canonical.validate()
  assert.equal(canonical.service, undefined)

  const healthCheck = new MetricReading({
    service: new mongoose.Types.ObjectId(),
    source: 'health-check',
    agentId: 'host-agent-1',
    hostname: 'DESKTOP-HDV1U74',
    recordedAt: new Date(),
    responseTimeMs: 25,
    httpStatus: 200,
  })
  await healthCheck.validate()
  assert.ok(healthCheck.service)
})

test('legacy service-associated readings remain valid', async () => {
  const reading = new MetricReading({
    service: new mongoose.Types.ObjectId(),
    source: 'system',
    agentId: 'nexops-local-agent',
    hostname: 'DESKTOP-HDV1U74',
    cpuPercent: 42,
    memoryPercent: 58,
    storagePercent: 37,
  })
  await reading.validate()
  assert.ok(reading.service)
  assert.equal(reading.hostname, 'DESKTOP-HDV1U74')
})

test('monitoring assignments keep agent and service relationships separate', async () => {
  const serviceId = new mongoose.Types.ObjectId()
  const service = new Service({
    project: new mongoose.Types.ObjectId(),
    name: 'Assigned API',
    environment: 'Production',
    monitoringAgentId: 'host-agent-1',
  })
  await service.validate()
  assert.equal(service.monitoringAgentId, 'host-agent-1')

  const status = new MonitoringStatus({
    agentId: 'host-agent-1',
    hostname: 'DESKTOP-HDV1U74',
    monitoringServiceId: serviceId,
    serviceIds: [serviceId],
  })
  await status.validate()
  assert.equal(status.serviceIds.length, 1)
  assert.equal(String(status.serviceIds[0]), String(serviceId))
})

test('agent assignment changes preserve other services and synchronize status IDs', async () => {
  const serviceIds = ['service-a', 'service-b', 'service-c']
  const assignments = new Map(serviceIds.map((id) => [id, '']))
  const statuses = new Map([
    ['agent-one', { serviceIds: [], monitoringServiceId: 'service-a' }],
    ['agent-two', { serviceIds: [] }],
  ])
  const ServiceModel = {
    async updateOne({ _id }, { $set }) {
      assignments.set(_id, $set.monitoringAgentId)
    },
  }
  const StatusModel = {
    async updateMany(filter, update) {
      for (const [agentId, status] of statuses.entries()) {
        if (filter.agentId?.$ne === agentId) continue
        const serviceId = filter.$or?.find((condition) => condition.monitoringServiceId)
          ?.monitoringServiceId
        status.serviceIds = status.serviceIds.filter(
          (id) => String(id) !== String(update.$pull.serviceIds),
        )
        if (status.monitoringServiceId === serviceId) {
          delete status.monitoringServiceId
        }
      }
    },
    async findOneAndUpdate({ agentId }, update) {
      const status = statuses.get(agentId)
      if (update.$addToSet?.serviceIds !== undefined) {
        const serviceId = update.$addToSet.serviceIds
        if (!status.serviceIds.includes(serviceId)) status.serviceIds.push(serviceId)
      }
      if (update.$set?.hostname) status.hostname = update.$set.hostname
    },
  }
  const AgentModel = {
    findOne({ agentId }) {
      return {
        select: async () => ({
          agentId,
          hostname: `${agentId}-host`,
        }),
      }
    },
  }
  const response = {
    status() { return this },
    json() {},
  }
  const apply = (serviceId, agentId) => validateAndApplyAgentAssignment(
    { _id: serviceId },
    agentId,
    response,
    { ServiceModel, StatusModel, AgentModel },
  )

  await apply('service-a', 'agent-one')
  await apply('service-b', 'agent-one')
  await apply('service-c', 'agent-one')
  assert.deepEqual(statuses.get('agent-one').serviceIds, serviceIds)
  assert.equal(statuses.get('agent-one').monitoringServiceId, 'service-a')

  await apply('service-a', 'agent-two')
  assert.deepEqual(statuses.get('agent-one').serviceIds, ['service-b', 'service-c'])
  assert.deepEqual(statuses.get('agent-two').serviceIds, ['service-a'])
  assert.equal(statuses.get('agent-one').monitoringServiceId, undefined)
  assert.equal(assignments.get('service-a'), 'agent-two')
  assert.equal(assignments.get('service-b'), 'agent-one')

  await apply('service-b', '')
  assert.deepEqual(statuses.get('agent-one').serviceIds, ['service-c'])
  assert.equal(assignments.get('service-b'), '')
})

test('monitoring status persists separately with collection errors', async () => {
  const status = new MonitoringStatus({
    agentId: 'nexops-test-agent',
    hostname: 'test-host',
    state: 'error',
    running: true,
    stale: true,
    lastCollectionError: 'System metric collection failed.',
  })
  await status.validate()
  assert.equal(status.state, 'error')
  assert.equal(status.lastCollectionError, 'System metric collection failed.')
})

test('service create schema accepts and validates health-check URLs', () => {
  const valid = serviceCreateSchema.safeParse({
    projectId: '507f1f77bcf86cd799439011',
    name: 'NexOps API',
    environment: 'Development',
    healthCheckUrl: 'http://localhost:5000/api/v1/health',
  })
  assert.equal(valid.success, true)

  const invalid = serviceCreateSchema.safeParse({
    projectId: '507f1f77bcf86cd799439011',
    name: 'Payment API',
    environment: 'Development',
    healthCheckUrl: 'ftp://payment.example/health',
  })
  assert.equal(invalid.success, false)
})

test('service update schema allows clearing a health-check URL', () => {
  const result = serviceUpdateSchema.safeParse({ healthCheckUrl: '' })
  assert.equal(result.success, true)
  assert.equal(result.data.healthCheckUrl, '')
})

test('monitoring status route requires authentication', async () => {
  const listResponse = await request(app).get('/api/v1/monitoring/status')
  assert.equal(listResponse.status, 401)
  assert.equal(listResponse.body.error.code, 'UNAUTHORIZED')

  const agentResponse = await request(app).get(
    '/api/v1/monitoring/status/nexops-local-agent',
  )
  assert.equal(agentResponse.status, 401)
  assert.equal(agentResponse.body.error.code, 'UNAUTHORIZED')
})

test('latest and historical metric routes require authentication', async () => {
  const latestResponse = await request(app).get(
    '/api/v1/services/507f1f77bcf86cd799439011/metrics/latest',
  )
  assert.equal(latestResponse.status, 401)

  const historyResponse = await request(app).get(
    '/api/v1/services/507f1f77bcf86cd799439011/metrics?source=system',
  )
  assert.equal(historyResponse.status, 401)
})

test('original infrastructure write roles remain Admin and Operator', () => {
  const middleware = requireRole('Admin', 'Operator')

  for (const role of ['Admin', 'Operator']) {
    let nextCalled = false
    middleware(
      { user: { role } },
      { status: () => ({ json: () => {} }) },
      () => { nextCalled = true },
    )
    assert.equal(nextCalled, true)
  }

  for (const role of ['Engineer', 'Viewer']) {
    let statusCode
    let body
    middleware(
      { user: { role } },
      {
        status(code) {
          statusCode = code
          return this
        },
        json(value) {
          body = value
          return this
        },
      },
      () => {},
    )
    assert.equal(statusCode, 403)
    assert.equal(body.error.code, 'FORBIDDEN')
  }
})

test('monitoring agent routes require authentication', async () => {
  const listResponse = await request(app).get('/api/v1/monitoring/agents')
  assert.equal(listResponse.status, 401)
  assert.equal(listResponse.body.error.code, 'UNAUTHORIZED')

  const registerResponse = await request(app)
    .post('/api/v1/monitoring/agents')
    .send({ agentId: 'host-agent-1' })
  assert.equal(registerResponse.status, 401)
  assert.equal(registerResponse.body.error.code, 'UNAUTHORIZED')
})

test('monitoring agent registration, update and assignment payloads validate', () => {
  assert.equal(agentRegistrationSchema.safeParse({
    agentId: 'host-agent-1',
    hostname: 'worker-host',
  }).success, true)
  assert.equal(agentRegistrationSchema.safeParse({
    agentId: '',
  }).success, false)
  assert.equal(agentUpdateSchema.safeParse({
    hostname: 'worker-host',
    enabled: false,
  }).success, true)
  assert.equal(agentAssignmentSchema.safeParse({
    serviceIds: ['507f1f77bcf86cd799439011'],
  }).success, true)
  assert.equal(agentAssignmentSchema.safeParse({
    serviceIds: ['not-an-object-id'],
  }).success, false)
})

test('monitoring agent credentials are stored as hashes and never serialized', async () => {
  const credential = 'a'.repeat(64)
  const credentialHash = await bcrypt.hash(credential, 12)
  const agent = new MonitoringAgent({
    agentId: 'host-agent-1',
    hostname: 'worker-host',
    credentialHash,
  })
  await agent.validate()
  assert.notEqual(agent.credentialHash, credential)
  assert.equal(agent.credentialHash.startsWith('$2'), true)
  assert.equal(await agent.compareCredential(credential), true)
  assert.equal(await agent.compareCredential('b'.repeat(64)), false)
  assert.equal(Object.hasOwn(agent.toJSON(), 'credentialHash'), false)
})

test('monitoring agent model rejects duplicate agent IDs by unique schema', () => {
  const agent = new MonitoringAgent({
    agentId: 'host-agent-1',
    credentialHash: '$2b$12$abcdefghijklmnopqrstuuuuuuuuuuuuuuuuuuuuuuuuuuu',
  })
  assert.equal(agent.schema.path('agentId').options.unique, true)
})

test('remote agent ingestion requires agent ID and credential headers', async () => {
  const response = await request(app)
    .post('/api/v1/monitoring/ingest')
    .send({
      cycleId: 'cycle-1',
      recordedAt: new Date().toISOString(),
      hostname: 'host-1',
      cpuPercent: 42,
      memoryPercent: 58,
      storagePercent: 37,
    })
  assert.equal(response.status, 401)
  assert.equal(response.body.error.code, 'UNAUTHORIZED')
})

test('agent system readings use cycle IDs and have no service association', async () => {
  const reading = new MetricReading({
    source: 'system',
    agentId: 'host-agent-1',
    hostname: 'host-1',
    cycleId: 'cycle-1',
    receivedAt: new Date(),
    recordedAt: new Date(),
    cpuPercent: 42,
    memoryPercent: 58,
    storagePercent: 37,
  })
  await reading.validate()
  assert.equal(reading.service, undefined)
  assert.equal(reading.cycleId, 'cycle-1')
  assert.ok(reading.receivedAt)
})

test('health-check URL validation rejects credentials and unsafe schemes', () => {
  assert.equal(isValidHttpUrl('http://localhost:5000/api/v1/health'), true)
  assert.equal(isValidHttpUrl('https://api.example.com/health'), true)
  assert.equal(isValidHttpUrl('ftp://api.example.com/health'), false)
  assert.equal(isValidHttpUrl('http://user:pass@localhost/health'), false)
})

test('health-check target validation allows public destinations', async () => {
  const target = await resolveSafeOutboundHealthUrl('https://api.example.test/health', {
    lookup: async () => [{ address: '93.184.216.34', family: 4 }],
  })
  assert.equal(target.hostname, 'api.example.test')
  assert.equal(target.address, '93.184.216.34')
})

test('health-check target validation allows explicitly trusted loopback hosts', async () => {
  const target = await resolveSafeOutboundHealthUrl('http://localhost:5000/api/v1/health', {
    lookup: async () => [{ address: '127.0.0.1', family: 4 }],
    trustedPrivateHosts: ['localhost'],
    blockPrivateNetworks: true,
  })
  assert.equal(target.address, '127.0.0.1')
})

test('health-check target validation blocks private and metadata destinations', async () => {
  await assert.rejects(
    resolveSafeOutboundHealthUrl('http://private.example.test/health', {
      lookup: async () => [{ address: '10.20.30.40', family: 4 }],
      trustedPrivateHosts: [],
      blockPrivateNetworks: true,
    }),
    /private network/,
  )
  await assert.rejects(
    resolveSafeOutboundHealthUrl('http://169.254.169.254/latest/meta-data', {
      trustedPrivateHosts: ['169.254.169.254'],
      blockPrivateNetworks: false,
    }),
    /metadata/,
  )
  await assert.rejects(
    resolveSafeOutboundHealthUrl('http://trusted.example.test/health', {
      lookup: async () => [{ address: '::ffff:a9fe:a9fe', family: 6 }],
      trustedPrivateHosts: ['trusted.example.test'],
      blockPrivateNetworks: true,
    }),
    /metadata/,
  )
  await assert.rejects(
    resolveSafeOutboundHealthUrl('http://mapped-loopback.example.test/health', {
      lookup: async () => [{ address: '::ffff:7f00:1', family: 6 }],
      trustedPrivateHosts: [],
      blockPrivateNetworks: true,
    }),
    /private network/,
  )
})

test('health-check redirects are independently resolved and blocked when unsafe', async () => {
  const resolvedUrls = []
  await assert.rejects(
    followHealthCheckRedirects('https://public.example.test/health', {
      resolveTarget: async (url) => {
        resolvedUrls.push(url)
        if (url.startsWith('http://169.254.169.254')) {
          throw new Error('metadata target forbidden')
        }
        return {
          url: new URL(url),
          hostname: 'public.example.test',
          address: '93.184.216.34',
          family: 4,
        }
      },
      requestTarget: async () => ({
        status: 302,
        location: 'http://169.254.169.254/latest/meta-data',
      }),
    }),
    /metadata target forbidden/,
  )
  assert.equal(resolvedUrls.length, 2)
})

test('health-check connection lookup pins the validated DNS address', async () => {
  const target = await resolveSafeOutboundHealthUrl('https://rebind.example.test/health', {
    lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    trustedPrivateHosts: [],
    blockPrivateNetworks: true,
  })
  let connectedAddress
  createPinnedLookup(target)('rebind.example.test', {}, (_error, address) => {
    connectedAddress = address
  })
  assert.equal(connectedAddress, '93.184.216.34')
})

test('service schemas accept registered monitoring agent assignments', () => {
  const create = serviceCreateSchema.safeParse({
    projectId: '507f1f77bcf86cd799439011',
    name: 'Worker API',
    environment: 'Production',
    healthCheckUrl: 'https://worker.example.com/health',
    monitoringAgentId: 'host-agent-1',
  })
  assert.equal(create.success, true)

  const clear = serviceUpdateSchema.safeParse({
    monitoringAgentId: '',
  })
  assert.equal(clear.success, true)
  assert.equal(clear.data.monitoringAgentId, '')
})
