import crypto from 'node:crypto'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import si from 'systeminformation'

export function buildMetricPayload({ cycleId, recordedAt, hostname, cpuPercent, memoryPercent, storagePercent }) {
  return {
    cycleId,
    recordedAt: recordedAt.toISOString(),
    hostname,
    cpuPercent,
    memoryPercent,
    storagePercent,
  }
}

async function collectHostMetrics() {
  const [cpu, memory, fsSize] = await Promise.all([
    si.currentLoad(),
    si.mem(),
    si.fsSize(),
  ])
  const memoryPercent = memory.total
    ? Math.round(((memory.total - memory.available) / memory.total) * 1000) / 10
    : null
  const rootDisk = fsSize
    .filter((disk) => disk.size > 0)
    .sort((a, b) => b.size - a.size)[0]
  const storagePercent = rootDisk?.size
    ? Math.round((rootDisk.used / rootDisk.size) * 1000) / 10
    : null
  return {
    cpuPercent: Math.round(cpu.currentLoad * 10) / 10,
    memoryPercent,
    storagePercent,
  }
}

export async function sendCollection() {
  const agentId = process.env.NEXOPS_AGENT_ID
  const credential = process.env.NEXOPS_AGENT_CREDENTIAL
  const ingestUrl = process.env.NEXOPS_INGEST_URL
  if (!agentId || !credential || !ingestUrl) {
    throw new Error('NEXOPS_AGENT_ID, NEXOPS_AGENT_CREDENTIAL and NEXOPS_INGEST_URL are required.')
  }
  const values = await collectHostMetrics()
  if (
    values.cpuPercent == null ||
    values.memoryPercent == null ||
    values.storagePercent == null
  ) {
    throw new Error('Host metric collection returned incomplete data.')
  }
  const payload = buildMetricPayload({
    cycleId: crypto.randomUUID(),
    recordedAt: new Date(),
    hostname: os.hostname(),
    ...values,
  })
  const response = await fetch(`${ingestUrl.replace(/\/$/, '')}/api/v1/monitoring/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Agent-ID': agentId,
      'X-Agent-Credential': credential,
    },
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    const body = await response.text()
    throw new Error(`Agent ingestion failed (${response.status}): ${body.slice(0, 500)}`)
  }
  return response.json()
}

async function main() {
  const intervalMs = Math.max(1000, Number(process.env.NEXOPS_COLLECTION_INTERVAL_MS) || 15000)
  await sendCollection()
  const timer = setInterval(() => {
    void sendCollection().catch((error) => console.error(error.message))
  }, intervalMs)
  timer.unref?.()
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  void main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
