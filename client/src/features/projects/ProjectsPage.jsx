import { useEffect, useState } from 'react'
import { http } from '../../api/http.js'
import { useAuth } from '../auth/useAuth.js'

const emptyProject = {
  name: '',
  description: '',
  status: 'active',
}

const emptyRepository = {
  name: '',
  provider: 'GitHub',
  url: '',
  defaultBranch: 'main',
}

const projectFieldClass =
  'w-full rounded-lg border border-white/[0.08] bg-[#101014] px-3 py-2.5 text-sm text-zinc-200 outline-none transition focus:border-violet-400/40'

export function ProjectsPage() {
  const { user } = useAuth()
  const canManage = Boolean(user && ['Admin', 'Engineer'].includes(user.role))
  const [projects, setProjects] = useState([])
  const [selected, setSelected] = useState(null)
  const [repositories, setRepositories] = useState([])
  const [projectForm, setProjectForm] = useState(emptyProject)
  const [repositoryForm, setRepositoryForm] = useState(emptyRepository)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState(false)
  const [success, setSuccess] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [projectDialogOpen, setProjectDialogOpen] = useState(false)
  const [editingProject, setEditingProject] = useState(null)
  const [projectSubmitting, setProjectSubmitting] = useState(false)
  const [repositorySubmitting, setRepositorySubmitting] = useState(false)
  const [repositoriesLoading, setRepositoriesLoading] = useState(false)
  const [editingRepository, setEditingRepository] = useState(null)

  async function openProject(project) {
    setSelected(project)
    setError('')
    setRepositoriesLoading(true)
    try {
      const response = await http.get(`/projects/${project._id}/repositories`)
      setRepositories(response.data.data)
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to load repositories.')
      setRepositories([])
    } finally {
      setRepositoriesLoading(false)
    }
  }

  useEffect(() => {
    let isMounted = true

    http
      .get('/projects')
      .then((response) => {
        if (isMounted) setProjects(response.data.data)
      })
      .catch((requestError) => {
        if (isMounted) {
          setLoadError(true)
          setError(
            requestError.response?.data?.error?.message ??
              'Unable to load projects.',
          )
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [])

  async function createProject(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    setProjectSubmitting(true)
    try {
      const response = editingProject
        ? await http.patch(`/projects/${editingProject._id}`, projectForm)
        : await http.post('/projects', projectForm)
      setProjects((current) =>
        editingProject
          ? current.map((project) => project._id === editingProject._id ? response.data.data : project)
          : [response.data.data, ...current],
      )
      setProjectForm(emptyProject)
      setSelected(response.data.data)
      setProjectDialogOpen(false)
      setEditingProject(null)
      setSuccess(editingProject ? 'Project updated successfully.' : 'Project created successfully.')
      await openProject(response.data.data)
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to save project.')
    } finally {
      setProjectSubmitting(false)
    }
  }

  function startProjectEdit(project) {
    setEditingProject(project)
    setProjectForm({
      name: project.name,
      description: project.description ?? '',
      status: project.status ?? 'active',
    })
    setProjectDialogOpen(true)
  }

  async function archiveProject(project) {
    if (!window.confirm(`Archive "${project.name}"?`)) return
    setError('')
    setSuccess('')
    try {
      const response = await http.patch(`/projects/${project._id}`, { status: 'archived' })
      setProjects((current) => current.map((item) => item._id === project._id ? response.data.data : item))
      if (selected?._id === project._id) setSelected(response.data.data)
      setSuccess(`"${project.name}" was archived.`)
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to archive project.')
    }
  }

  async function addRepository(event) {
    event.preventDefault()
    if (!selected) return
    setError('')
    setSuccess('')
    setRepositorySubmitting(true)
    try {
      const response = editingRepository
        ? await http.patch(`/projects/repositories/${editingRepository._id}`, repositoryForm)
        : await http.post(`/projects/${selected._id}/repositories`, repositoryForm)
      setRepositories((current) => editingRepository
        ? current.map((repository) => repository._id === editingRepository._id ? response.data.data : repository)
        : [...current, response.data.data],
      )
      setRepositoryForm(emptyRepository)
      setEditingRepository(null)
      setSuccess(editingRepository ? 'Repository updated.' : 'Repository added.')
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to save repository.')
    } finally {
      setRepositorySubmitting(false)
    }
  }

  async function removeRepository(repository) {
    if (!window.confirm(`Remove repository "${repository.name}"?`)) return
    setError('')
    setSuccess('')
    try {
      await http.delete(`/projects/repositories/${repository._id}`)
      setRepositories((current) => current.filter((item) => item._id !== repository._id))
      setSuccess('Repository removed.')
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to remove repository.')
    }
  }

  function startRepositoryEdit(repository) {
    setEditingRepository(repository)
    setRepositoryForm({
      name: repository.name,
      provider: repository.provider ?? 'GitHub',
      url: repository.url,
      defaultBranch: repository.defaultBranch ?? 'main',
    })
  }

  function cancelProjectDialog() {
    setProjectDialogOpen(false)
    setEditingProject(null)
    setProjectForm(emptyProject)
  }

  const filteredProjects = projects.filter((project) => {
    const matchesSearch = `${project.name} ${project.description ?? ''}`.toLowerCase().includes(search.trim().toLowerCase())
    return matchesSearch && (statusFilter === 'all' || project.status === statusFilter)
  })

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 border-b border-white/[0.07] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300/80">Workspace</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100 sm:text-4xl">Projects</h1>
          <p className="mt-2 text-sm text-zinc-400">Manage project activity and connected repositories.</p>
        </div>
        {canManage && (
          <button type="button" onClick={() => { setEditingProject(null); setProjectForm(emptyProject); setProjectDialogOpen(true) }} className="inline-flex h-10 items-center justify-center rounded-lg bg-violet-500 px-4 text-sm font-medium text-white shadow-lg shadow-violet-950/20 transition hover:bg-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/50">
            Add project
          </button>
        )}
      </section>

      {error && (
        <div role="alert" className="flex items-center justify-between rounded-xl border border-red-400/20 bg-red-400/[0.06] px-4 py-3 text-sm text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="ml-4 text-xs text-red-200/70 hover:text-red-100">Dismiss</button>
        </div>
      )}
      {success && (
        <div role="status" className="flex items-center justify-between rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] px-4 py-3 text-sm text-emerald-300">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess('')} className="ml-4 text-xs text-emerald-200/70 hover:text-emerald-100">Dismiss</button>
        </div>
      )}

      {projectDialogOpen && canManage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-8" role="dialog" aria-modal="true" aria-labelledby="project-form-title">
          <button type="button" aria-label="Close project form" className="absolute inset-0 cursor-default" onClick={cancelProjectDialog} />
          <form onSubmit={createProject} className="relative z-10 w-full max-w-xl rounded-xl border border-white/[0.08] bg-[#18181B] p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div><h2 id="project-form-title" className="text-lg font-semibold text-zinc-100">{editingProject ? 'Edit project' : 'Create project'}</h2><p className="mt-1 text-xs text-zinc-500">Project details and lifecycle status.</p></div>
              <button type="button" aria-label="Close" onClick={cancelProjectDialog} className="rounded-lg border border-white/[0.08] p-2 text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200">×</button>
            </div>
            <div className="mt-5 space-y-4">
              <label className="block text-xs font-medium text-zinc-400">Project name
                <input required minLength={2} maxLength={120} value={projectForm.name} onChange={(event) => setProjectForm((current) => ({ ...current, name: event.target.value }))} className={`mt-2 ${projectFieldClass}`} />
              </label>
              <label className="block text-xs font-medium text-zinc-400">Description
                <textarea maxLength={1000} value={projectForm.description} onChange={(event) => setProjectForm((current) => ({ ...current, description: event.target.value }))} className={`mt-2 min-h-24 ${projectFieldClass}`} />
              </label>
              {editingProject && (
                <label className="block text-xs font-medium text-zinc-400">Status
                  <select value={projectForm.status} onChange={(event) => setProjectForm((current) => ({ ...current, status: event.target.value }))} className={`mt-2 ${projectFieldClass}`}>
                    <option value="active">Active</option><option value="archived">Archived</option>
                  </select>
                </label>
              )}
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={cancelProjectDialog} className="rounded-lg border border-white/[0.08] px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-white/[0.05]">Cancel</button>
              <button type="submit" disabled={projectSubmitting} className="rounded-lg bg-violet-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-60">{projectSubmitting ? 'Saving...' : editingProject ? 'Save changes' : 'Create project'}</button>
            </div>
          </form>
        </div>
      )}

      <section className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(340px,0.9fr)]">
        <article className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#151518]">
          <div className="border-b border-white/[0.07] px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-sm font-semibold text-zinc-100">Projects</h2><p className="mt-1 text-xs text-zinc-500">{filteredProjects.length} of {projects.length} projects</p></div>
              <div className="flex gap-2">
                <input aria-label="Search projects" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search projects" className="h-9 min-w-32 rounded-lg border border-white/[0.08] bg-[#101014] px-3 text-xs text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-violet-400/40" />
                <select aria-label="Filter project status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-9 rounded-lg border border-white/[0.08] bg-[#101014] px-3 text-xs text-zinc-300 outline-none focus:border-violet-400/40">
                  <option value="all">All status</option><option value="active">Active</option><option value="archived">Archived</option>
                </select>
              </div>
            </div>
          </div>
          {loading ? (
            <div role="status" aria-label="Loading projects" className="space-y-3 p-5">{[0, 1, 2].map((row) => <div key={row} className="h-24 animate-pulse rounded-lg bg-white/[0.04]" />)}</div>
          ) : loadError ? (
            <div className="px-5 py-12 text-center"><p className="text-sm font-medium text-zinc-300">Projects unavailable</p><p className="mt-1 text-xs text-zinc-500">The project list could not be loaded.</p></div>
          ) : filteredProjects.length === 0 ? (
            <div className="px-5 py-12 text-center"><p className="text-sm font-medium text-zinc-300">{projects.length ? 'No matching projects' : 'No projects yet'}</p><p className="mt-1 text-xs text-zinc-500">{projects.length ? 'Try another search or status filter.' : 'Create a project to get your workspace started.'}</p></div>
          ) : (
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              {filteredProjects.map((project) => (
                <article key={project._id} className={`min-w-0 rounded-xl border p-4 transition duration-150 hover:-translate-y-0.5 hover:bg-[#1B1B20] ${selected?._id === project._id ? 'border-violet-400/30 bg-violet-400/[0.04]' : 'border-white/[0.07] bg-[#18181B] hover:border-white/[0.13]'}`}>
                  <button type="button" onClick={() => openProject(project)} className="w-full text-left focus:outline-none focus:ring-2 focus:ring-violet-400/40">
                    <div className="flex items-start justify-between gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-violet-400/15 bg-violet-400/[0.07] text-sm font-semibold text-violet-200">{project.name?.charAt(0)?.toUpperCase() || 'P'}</span>
                      <span className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${project.status === 'archived' ? 'border-zinc-400/15 bg-zinc-400/[0.05] text-zinc-400' : 'border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-300'}`}>{project.status === 'archived' ? 'Archived' : 'Active'}</span>
                    </div>
                    <h3 className="mt-4 break-words text-sm font-semibold text-zinc-100">{project.name}</h3>
                    <p className="mt-1 min-h-10 break-words text-xs leading-5 text-zinc-500">{project.description || 'No description provided.'}</p>
                    <p className="mt-3 border-t border-white/[0.06] pt-3 text-[11px] text-zinc-500">{project.owner?.name ? `Owner · ${project.owner.name}` : 'Project workspace'}</p>
                  </button>
                  {canManage && (
                    <div className="mt-3 flex gap-2">
                      <button type="button" onClick={() => startProjectEdit(project)} className="rounded-md border border-white/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-white/[0.05]">Edit</button>
                      {project.status !== 'archived' && <button type="button" onClick={() => archiveProject(project)} className="rounded-md border border-amber-400/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-300 hover:bg-amber-400/[0.06]">Archive</button>}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </article>

        <article className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#151518]">
          {selected ? (
            <>
              <div className="border-b border-white/[0.07] p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-violet-300/80">Project details</p><h2 className="mt-2 break-words text-lg font-semibold text-zinc-100">{selected.name}</h2><p className="mt-1 break-words text-sm leading-6 text-zinc-400">{selected.description || 'No description provided.'}</p></div>
                  <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-medium ${selected.status === 'archived' ? 'border-zinc-400/15 bg-zinc-400/[0.05] text-zinc-400' : 'border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-300'}`}>{selected.status === 'archived' ? 'Archived' : 'Active'}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {canManage && <button type="button" onClick={() => startProjectEdit(selected)} className="rounded-lg border border-white/[0.08] px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.05]">Edit project</button>}
                  {canManage && selected.status !== 'archived' && <button type="button" onClick={() => archiveProject(selected)} className="rounded-lg border border-amber-400/15 px-3 py-2 text-xs font-medium text-amber-300 hover:bg-amber-400/[0.06]">Archive project</button>}
                </div>
              </div>
              <div className="p-5">
                <div className="flex items-center justify-between gap-3">
                  <div><h3 className="text-sm font-semibold text-zinc-100">Repositories</h3><p className="mt-1 text-xs text-zinc-500">Linked source repositories</p></div>
                  {canManage && <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[10px] text-zinc-400">{repositories.length} linked</span>}
                </div>
                {canManage && (
                  <form onSubmit={addRepository} className="mt-4 rounded-lg border border-white/[0.07] bg-[#18181B] p-4">
                    <h4 className="text-xs font-semibold text-zinc-300">{editingRepository ? 'Edit repository' : 'Add repository'}</h4>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <input aria-label="Repository name" required maxLength={120} placeholder="Repository name" value={repositoryForm.name} onChange={(event) => setRepositoryForm((current) => ({ ...current, name: event.target.value }))} className={projectFieldClass} />
                      <select aria-label="Repository provider" value={repositoryForm.provider} onChange={(event) => setRepositoryForm((current) => ({ ...current, provider: event.target.value }))} className={projectFieldClass}>
                        <option>GitHub</option><option>GitLab</option><option>Bitbucket</option><option>Other</option>
                      </select>
                      <input aria-label="Repository URL" required type="url" maxLength={500} placeholder="https://github.com/org/repo" value={repositoryForm.url} onChange={(event) => setRepositoryForm((current) => ({ ...current, url: event.target.value }))} className={projectFieldClass} />
                      <input aria-label="Default branch" maxLength={120} placeholder="main" value={repositoryForm.defaultBranch} onChange={(event) => setRepositoryForm((current) => ({ ...current, defaultBranch: event.target.value }))} className={projectFieldClass} />
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button type="submit" disabled={repositorySubmitting} className="rounded-lg bg-violet-500 px-3 py-2 text-xs font-medium text-white hover:bg-violet-400 disabled:opacity-60">{repositorySubmitting ? 'Saving...' : editingRepository ? 'Save repository' : 'Add repository'}</button>
                      {editingRepository && <button type="button" onClick={() => { setEditingRepository(null); setRepositoryForm(emptyRepository) }} className="rounded-lg border border-white/[0.08] px-3 py-2 text-xs text-zinc-300 hover:bg-white/[0.05]">Cancel</button>}
                    </div>
                  </form>
                )}
                {repositoriesLoading ? (
                  <p role="status" className="mt-4 text-xs text-zinc-500">Loading repositories...</p>
                ) : repositories.length === 0 ? (
                  <p className="mt-4 rounded-lg border border-dashed border-white/[0.08] px-4 py-6 text-center text-xs text-zinc-500">No repositories linked to this project.</p>
                ) : (
                  <div className="mt-4 divide-y divide-white/[0.06] rounded-lg border border-white/[0.07]">
                    {repositories.map((repository) => (
                      <div key={repository._id} className="flex min-w-0 items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="break-words text-sm font-medium text-zinc-200">{repository.name}</p>
                          <a href={repository.url} target="_blank" rel="noreferrer" className="mt-1 block break-all text-xs text-blue-300 hover:text-blue-200">{repository.provider} · {repository.defaultBranch}</a>
                        </div>
                        {canManage && (
                          <div className="flex shrink-0 gap-2">
                            <button type="button" onClick={() => startRepositoryEdit(repository)} className="text-xs font-medium text-zinc-400 hover:text-zinc-100">Edit</button>
                            <button type="button" onClick={() => removeRepository(repository)} className="text-xs font-medium text-red-300 hover:text-red-200">Remove</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex min-h-64 flex-col items-center justify-center px-6 py-10 text-center">
              <span className="grid h-11 w-11 place-items-center rounded-xl border border-violet-400/15 bg-violet-400/[0.06] text-violet-300">
                <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6"><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h6l1.5 1.5h9v10.5H3.75zM3.75 6.75V4.5h6l1.5 1.5" /></svg>
              </span>
              <p className="mt-4 text-sm font-medium text-zinc-300">Select a project</p>
              <p className="mt-1 max-w-xs text-xs leading-5 text-zinc-500">Choose a project to review its details and linked repositories.</p>
            </div>
          )}
        </article>
      </section>
    </div>
  )
}
