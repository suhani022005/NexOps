export function buildDeploymentPayload(form) {
  const payload = {
    projectId: form.projectId,
    environment: form.environment,
    version: form.version,
  }

  if (form.status) payload.status = form.status
  if (form.notes) payload.notes = form.notes
  if (form.repositoryId) payload.repositoryId = form.repositoryId

  return payload
}
