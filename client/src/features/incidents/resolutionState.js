export function hasSavedResolution(incident) {
  return String(incident.resolution ?? '').trim().length > 0
}

export function resolutionButtonLabel(incident, resolutionDrafts) {
  return hasSavedResolution(incident, resolutionDrafts)
    ? 'Update Resolution'
    : 'Save Resolution'
}
