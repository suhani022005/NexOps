import assert from 'node:assert/strict'
import test from 'node:test'
import os from 'node:os'
import { buildMetricPayload } from '../src/agent.js'

test('agent payload uses a cycle ID, host identity and real metric fields', () => {
  const recordedAt = new Date('2026-12-21T10:00:00.000Z')
  const payload = buildMetricPayload({
    cycleId: 'cycle-1',
    recordedAt,
    hostname: os.hostname(),
    cpuPercent: 42.1,
    memoryPercent: 58.2,
    storagePercent: 37.3,
  })
  assert.equal(payload.cycleId, 'cycle-1')
  assert.equal(payload.hostname, os.hostname())
  assert.equal(payload.recordedAt, recordedAt.toISOString())
  assert.equal(payload.cpuPercent, 42.1)
  assert.equal(payload.memoryPercent, 58.2)
  assert.equal(payload.storagePercent, 37.3)
})

test('agent payload fields remain within metric bounds', () => {
  for (const value of [0, 100, 42.5]) {
    const payload = buildMetricPayload({
      cycleId: `cycle-${value}`,
      recordedAt: new Date(),
      hostname: 'test-host',
      cpuPercent: value,
      memoryPercent: value,
      storagePercent: value,
    })
    assert.equal(payload.cpuPercent >= 0 && payload.cpuPercent <= 100, true)
  }
})
