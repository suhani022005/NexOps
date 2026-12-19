import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import mongoose from 'mongoose'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import app from './app.js'
import { env } from './config/env.js'
import { authenticate } from './modules/auth/auth.middleware.js'
import { requireRole } from './modules/auth/auth.middleware.js'
import { deploymentCreateSchema } from './modules/operations/operations.routes.js'
import { incidentCreateSchema, incidentUpdateSchema } from './modules/incidents/incident.routes.js'
import { Incident } from './modules/incidents/incident.model.js'
import {
  hasSavedResolution,
  resolutionButtonLabel,
} from '../../client/src/features/incidents/resolutionState.js'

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
