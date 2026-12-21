import os from 'node:os'
import net from 'node:net'
import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import mongoose from 'mongoose'
import si from 'systeminformation'
import { performance } from 'node:perf_hooks'
import { env } from '../../config/env.js'
import { MetricReading } from './metric.model.js'
import { Service } from './service.model.js'
import { MonitoringStatus } from './monitoring-status.model.js'

let metricTimer
let healthTimer
let retentionTimer
let running = false
let collectingMetrics = false
let checkingHealth = false
let lastCollectionAt = null
let lastCollectionError = ''
let lastHealthCheckAt = null

function clampPercent(value) {
  if (!Number.isFinite(value)) return null
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10))
}

async function persistMonitoringStatus(update) {
  try {
    const legacyServiceIds = []
    if (mongoose.isValidObjectId(env.MONITORING_SERVICE_ID)) {
      const legacyService = await Service.findById(env.MONITORING_SERVICE_ID).select('_id')
      if (legacyService) {
        await Service.updateOne(
          { _id: legacyService._id },
          { $set: { monitoringAgentId: env.MONITORING_AGENT_ID } },
        )
        legacyServiceIds.push(legacyService._id)
      }
    }
    const assignedServices = await Service.find({
      monitoringAgentId: env.MONITORING_AGENT_ID,
    }).select('_id')
    const serviceIds = new Map()
    for (const serviceId of legacyServiceIds) {
      serviceIds.set(String(serviceId), serviceId)
    }
    for (const service of assignedServices) {
      serviceIds.set(String(service._id), service._id)
    }
    const statusUpdate = {
      hostname: os.hostname(),
      ...update,
      lastHeartbeatAt: new Date(),
      serviceIds: Array.from(serviceIds.values()),
    }
    if (legacyServiceIds.length > 0) {
      statusUpdate.monitoringServiceId = legacyServiceIds[0]
    }
    await MonitoringStatus.findOneAndUpdate(
      { agentId: env.MONITORING_AGENT_ID },
      { $set: statusUpdate },
      { upsert: true, setDefaultsOnInsert: true },
    )
  } catch {
    // Status persistence must not interrupt metric collection or the API process.
  }
}

async function collectSystemReading() {
  if (collectingMetrics) return
  collectingMetrics = true
  try {
    const [cpu, memory, fsSize] = await Promise.all([
      si.currentLoad(),
      si.mem(),
      si.fsSize(),
    ])
    const memoryPercent = memory.total
      ? clampPercent(((memory.total - memory.available) / memory.total) * 100)
      : null
    const rootDisk = fsSize
      .filter((disk) => disk.size > 0)
      .sort((a, b) => b.size - a.size)[0]
    const storagePercent = rootDisk?.size
      ? clampPercent((rootDisk.used / rootDisk.size) * 100)
      : null
    const cpuPercent = clampPercent(cpu.currentLoad)
    if (
      cpuPercent === null ||
      memoryPercent === null ||
      storagePercent === null
    ) {
      throw new Error('System metric collection returned incomplete CPU, memory or disk data.')
    }
    const recordedAt = new Date()

    await MetricReading.create({
      recordedAt,
      source: 'system',
      agentId: env.MONITORING_AGENT_ID,
      hostname: os.hostname(),
      cpuPercent,
      memoryPercent,
      storagePercent,
      responseTimeMs: 0,
    })

    lastCollectionAt = recordedAt
    lastCollectionError = ''
    await persistMonitoringStatus({
      state: 'connected',
      running,
      stale: false,
      lastCollectionAt,
      lastCollectionError: '',
    })
  } catch (error) {
    lastCollectionError = error?.message || 'System metric collection failed.'
    await persistMonitoringStatus({
      state: 'error',
      running,
      stale: true,
      lastCollectionAt,
      lastCollectionError,
    })
  } finally {
    collectingMetrics = false
  }
}

export function isValidHttpUrl(value) {
  try {
    const url = new URL(value)
    return (
      (url.protocol === 'http:' || url.protocol === 'https:')
      && !url.username
      && !url.password
    )
  } catch {
    return false
  }
}

function normalizeHostname(hostname) {
  return hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
}

function isPrivateIpv4(address) {
  const [first, second] = address.split('.').map(Number)
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 198 && (second === 18 || second === 19)) ||
    first >= 224
  )
}

function isMetadataAddress(address) {
  const normalized = address.toLowerCase()
  if (
    normalized.startsWith('169.254.') ||
    normalized === '100.100.100.200' ||
    normalized === 'fd00:ec2::254'
  ) return true
  if (net.isIP(normalized) !== 6) return false
  const groups = ipv6Groups(normalized)
  if (
    groups.length !== 8 ||
    !groups.slice(0, 5).every((group) => group === 0) ||
    groups[5] !== 0xffff
  ) return false
  const mapped = [
    groups[6] >> 8,
    groups[6] & 0xff,
    groups[7] >> 8,
    groups[7] & 0xff,
  ].join('.')
  return isMetadataAddress(mapped)
}

function ipv6Groups(address) {
  let normalized = address.toLowerCase()
  const embeddedIpv4 = normalized.match(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (embeddedIpv4) {
    const [, first, second, third, fourth] = embeddedIpv4
    const firstGroup = ((Number(first) << 8) | Number(second)).toString(16)
    const secondGroup = ((Number(third) << 8) | Number(fourth)).toString(16)
    normalized = normalized.replace(embeddedIpv4[0], `${firstGroup}:${secondGroup}`)
  }
  const halves = normalized.split('::')
  const parseHalf = (half) => half
    ? half.split(':').filter(Boolean).map((group) => Number.parseInt(group, 16))
    : []
  const left = parseHalf(halves[0])
  const right = parseHalf(halves[1] || '')
  return halves.length === 2
    ? [...left, ...Array(8 - left.length - right.length).fill(0), ...right]
    : left
}

function isBlockedAddress(address) {
  const family = net.isIP(address)
  if (family === 4) return isPrivateIpv4(address)
  if (family !== 6) return true
  const normalized = address.toLowerCase()
  const groups = ipv6Groups(normalized)
  if (
    groups.length === 8 &&
    groups.slice(0, 5).every((group) => group === 0) &&
    groups[5] === 0xffff
  ) {
    const mapped = [
      groups[6] >> 8,
      groups[6] & 0xff,
      groups[7] >> 8,
      groups[7] & 0xff,
    ].join('.')
    return isBlockedAddress(mapped)
  }
  return (
    normalized === '::' ||
    normalized === '::1' ||
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb') ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd')
  )
}

export function createPinnedLookup(target) {
  return (_hostname, _options, callback) => {
    callback(null, target.address, target.family)
  }
}

export async function resolveSafeOutboundHealthUrl(
  value,
  {
    lookup = dns.lookup,
    trustedPrivateHosts = env.HEALTH_CHECK_TRUSTED_PRIVATE_HOSTS,
    blockPrivateNetworks = env.HEALTH_CHECK_BLOCK_PRIVATE_NETWORKS,
  } = {},
) {
  if (!isValidHttpUrl(value)) throw new Error('Health-check URL is invalid.')
  const url = new URL(value)
  const hostname = normalizeHostname(url.hostname)
  const addressLiteral = net.isIP(hostname)
  const addresses = addressLiteral
    ? [{ address: hostname, family: addressLiteral }]
    : await lookup(hostname, { all: true, verbatim: true })
  if (!addresses.length) throw new Error('Health-check host did not resolve.')
  const trusted = trustedPrivateHosts.some(
    (trustedHost) => normalizeHostname(trustedHost) === hostname,
  )
  for (const entry of addresses) {
    if (isMetadataAddress(entry.address)) {
      throw new Error('Health-check target resolves to a forbidden metadata address.')
    }
    if (blockPrivateNetworks && isBlockedAddress(entry.address) && !trusted) {
      throw new Error('Health-check target resolves to a private network address.')
    }
  }
  return { url, hostname, address: addresses[0].address, family: addresses[0].family }
}

function requestPinnedHealthTarget(target, timeoutMs) {
  return new Promise((resolve, reject) => {
    const transport = target.url.protocol === 'https:' ? https : http
    const req = transport.request(
      {
        protocol: target.url.protocol,
        hostname: target.hostname,
        port: target.url.port || undefined,
        path: `${target.url.pathname}${target.url.search}`,
        method: 'GET',
        headers: { Accept: 'application/json,text/plain,*/*' },
        lookup: createPinnedLookup(target),
      },
      (res) => {
        res.resume()
        res.on('end', () => resolve({
          status: res.statusCode || 0,
          location: res.headers.location,
        }))
      },
    )
    req.setTimeout(timeoutMs, () => {
      req.destroy(Object.assign(new Error('Health check timed out.'), { name: 'AbortError' }))
    })
    req.on('error', reject)
    req.end()
  })
}

export async function followHealthCheckRedirects(
  value,
  {
    resolveTarget = resolveSafeOutboundHealthUrl,
    requestTarget = requestPinnedHealthTarget,
    timeoutMs = env.HEALTH_CHECK_TIMEOUT_MS,
    maxRedirects = 5,
  } = {},
) {
  let currentUrl = value
  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount += 1) {
    const target = await resolveTarget(currentUrl)
    const result = await requestTarget(target, timeoutMs)
    if (![301, 302, 303, 307, 308].includes(result.status) || !result.location) {
      return { target, response: result }
    }
    if (redirectCount === maxRedirects) {
      throw new Error('Health check exceeded the redirect limit.')
    }
    currentUrl = new URL(result.location, target.url).toString()
  }
  throw new Error('Health check exceeded the redirect limit.')
}

async function checkServiceHealth(service) {
  const checkedAt = new Date()
  const url = service.healthCheckUrl?.trim()
  if (!url) {
    await Service.updateOne(
      { _id: service._id },
      {
        $set: {
          health: 'Unknown',
          lastCheckAt: checkedAt,
          lastCheckStatus: null,
          lastResponseTimeMs: null,
          lastCheckError: 'Health-check URL is not configured.',
        },
      },
    )
    return
  }
  if (!isValidHttpUrl(url)) {
    await Service.updateOne(
      { _id: service._id },
      {
        $set: {
          health: 'Down',
          lastCheckAt: checkedAt,
          lastCheckStatus: null,
          lastResponseTimeMs: null,
          lastCheckError: 'Health-check URL is invalid.',
        },
      },
    )
    return
  }

  const startedAt = performance.now()
  let lastHttpStatus
  try {
    const { response } = await followHealthCheckRedirects(url)
    const responseTimeMs = Math.max(
      0,
      Math.round(performance.now() - startedAt),
    )
    const health = response.status >= 200 && response.status < 300
      ? 'Healthy'
      : response.status >= 500
        ? 'Down'
        : 'Degraded'
    const update = {
      health,
      lastCheckAt: checkedAt,
      lastCheckStatus: response.status,
      lastResponseTimeMs: responseTimeMs,
      lastCheckError: response.status >= 200 && response.status < 300
        ? ''
        : `HTTP ${response.status}`,
    }
    if (response.status >= 200 && response.status < 300) {
      update.lastSuccessfulCheckAt = checkedAt
    }

    await Service.updateOne({ _id: service._id }, { $set: update })
    await MetricReading.create({
      service: service._id,
      recordedAt: checkedAt,
      source: 'health-check',
      agentId: env.MONITORING_AGENT_ID,
      hostname: os.hostname(),
      responseTimeMs,
      httpStatus: response.status,
    })
    lastHttpStatus = response.status
  } catch (error) {
    const responseTimeMs = Math.max(
      0,
      Math.round(performance.now() - startedAt),
    )
    await Service.updateOne(
      { _id: service._id },
      {
        $set: {
          health: 'Down',
          lastCheckAt: checkedAt,
          lastCheckStatus: null,
          lastResponseTimeMs: responseTimeMs,
          lastCheckError: error?.name === 'AbortError'
            ? 'Health check timed out.'
            : error?.message?.includes('private network') ||
                error?.message?.includes('metadata')
              ? 'Health-check target is blocked by egress policy.'
              : 'Health endpoint is unreachable.',
        },
      },
    )
    await MetricReading.create({
      service: service._id,
      recordedAt: checkedAt,
      source: 'health-check',
      agentId: env.MONITORING_AGENT_ID,
      hostname: os.hostname(),
      responseTimeMs,
      httpStatus: lastHttpStatus,
    })
  }
}

async function runHealthChecks() {
  if (checkingHealth) return
  checkingHealth = true
  try {
    const services = await Service.find({
      healthCheckUrl: { $exists: true, $ne: '' },
    }).select('_id healthCheckUrl')
    for (const service of services) {
      await checkServiceHealth(service)
    }
    lastHealthCheckAt = new Date()
  } catch (error) {
    lastCollectionError =
      error?.message || 'Scheduled health checks failed.'
  } finally {
    checkingHealth = false
  }
}

async function pruneMetricHistory() {
  const cutoff = new Date(
    Date.now() -
      env.METRICS_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  )
  await MetricReading.deleteMany({ recordedAt: { $lt: cutoff } })
}

export function getMonitoringStatus() {
  const staleAfterMs = env.METRICS_COLLECTION_INTERVAL_MS * 3
  const stale = lastCollectionAt
    ? Date.now() - lastCollectionAt.getTime() > staleAfterMs
    : Boolean(env.MONITORING_SERVICE_ID)
  return {
    running,
    agentId: env.MONITORING_AGENT_ID,
    hostname: os.hostname(),
    monitoringServiceId: env.MONITORING_SERVICE_ID || null,
    collectionIntervalMs: env.METRICS_COLLECTION_INTERVAL_MS,
    healthCheckIntervalMs: env.HEALTH_CHECK_INTERVAL_MS,
    lastCollectionAt,
    lastCollectionError,
    lastHealthCheckAt,
    stale,
  }
}

export function startMonitoringWorker() {
  if (running) return getMonitoringStatus()
  running = true
  if (env.MONITORING_MODE === 'local') {
    void persistMonitoringStatus({
      state: 'unknown',
      running: true,
      stale: true,
      lastCollectionError: lastCollectionError || '',
    })
    void collectSystemReading()
    metricTimer = setInterval(
      () => void collectSystemReading(),
      env.METRICS_COLLECTION_INTERVAL_MS,
    )
    metricTimer.unref?.()
  } else {
    void persistMonitoringStatus({
      state: 'unknown',
      running: false,
      stale: true,
      lastCollectionError: 'Embedded host collection is disabled in central agent mode.',
    })
  }
  void runHealthChecks()
  healthTimer = setInterval(
    () => void runHealthChecks(),
    env.HEALTH_CHECK_INTERVAL_MS,
  )
  retentionTimer = setInterval(
    () => void pruneMetricHistory().catch(() => {}),
    60 * 60 * 1000,
  )
  metricTimer.unref?.()
  healthTimer.unref?.()
  retentionTimer.unref?.()
  return getMonitoringStatus()
}

export function stopMonitoringWorker() {
  clearInterval(metricTimer)
  clearInterval(healthTimer)
  clearInterval(retentionTimer)
  metricTimer = undefined
  healthTimer = undefined
  retentionTimer = undefined
  running = false
  void persistMonitoringStatus({
    state: 'disconnected',
    running: false,
    stale: true,
    lastCollectionAt,
    lastCollectionError,
  })
}
