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

export function ProjectsPage() {
  const { user } = useAuth()
  const canManage = user && ['Admin', 'Engineer'].includes(user.role)
  const [projects, setProjects] = useState([])
  const [selected, setSelected] = useState(null)
  const [repositories, setRepositories] = useState([])
  const [projectForm, setProjectForm] = useState(emptyProject)
  const [repositoryForm, setRepositoryForm] = useState(emptyRepository)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function openProject(project) {
    setSelected(project)
    setError('')
    try {
      const response = await http.get(`/projects/${project._id}/repositories`)
      setRepositories(response.data.data)
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to load repositories.')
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
    try {
      const response = await http.post('/projects', projectForm)
      setProjects((current) => [response.data.data, ...current])
      setProjectForm(emptyProject)
      await openProject(response.data.data)
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to create project.')
    }
  }

  async function addRepository(event) {
    event.preventDefault()
    if (!selected) return
    setError('')
    try {
      const response = await http.post(
        `/projects/${selected._id}/repositories`,
        repositoryForm,
      )
      setRepositories((current) => [...current, response.data.data])
      setRepositoryForm(emptyRepository)
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to add repository.')
    }
  }

  async function removeRepository(repository) {
    setError('')
    try {
      await http.delete(`/projects/repositories/${repository._id}`)
      setRepositories((current) => current.filter((item) => item._id !== repository._id))
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message ?? 'Unable to remove repository.')
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-indigo-600">Workspace</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900">Projects</h1>
          <p className="mt-2 text-sm text-slate-500">
            Manage project ownership and repository metadata.
          </p>
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {canManage && (
        <form
          onSubmit={createProject}
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-[1fr_2fr_auto]"
        >
          <label className="text-sm font-medium text-slate-700">
            Name
            <input
              required
              minLength={2}
              value={projectForm.name}
              onChange={(event) =>
                setProjectForm((current) => ({ ...current, name: event.target.value }))
              }
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Description
            <input
              value={projectForm.description}
              onChange={(event) =>
                setProjectForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <button
            type="submit"
            className="self-end rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white"
          >
            Add project
          </button>
        </form>
      )}

      <section className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">All projects</h2>
          </div>
          {loading ? (
            <p className="p-5 text-sm text-slate-500">Loading projects...</p>
          ) : projects.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No projects yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {projects.map((project) => (
                <button
                  type="button"
                  key={project._id}
                  onClick={() => openProject(project)}
                  className={`w-full px-5 py-4 text-left hover:bg-slate-50 ${
                    selected?._id === project._id ? 'bg-indigo-50' : ''
                  }`}
                >
                  <span className="flex items-center justify-between gap-3">
                    <span>
                      <span className="block text-sm font-medium text-slate-800">
                        {project.name}
                      </span>
                      <span className="mt-1 block text-xs text-slate-500">
                        {project.description || 'No description'}
                      </span>
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                      {project.status}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          {selected ? (
            <>
              <h2 className="text-lg font-semibold text-slate-900">{selected.name}</h2>
              <p className="mt-1 text-sm text-slate-500">
                {selected.description || 'No description'}
              </p>

              {canManage && (
                <form onSubmit={addRepository} className="mt-5 grid gap-3 rounded-lg bg-slate-50 p-4">
                  <h3 className="text-sm font-semibold text-slate-800">Add repository</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      aria-label="Repository name"
                      required
                      placeholder="Repository name"
                      value={repositoryForm.name}
                      onChange={(event) =>
                        setRepositoryForm((current) => ({
                          ...current,
                          name: event.target.value,
                        }))
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <select
                      aria-label="Repository provider"
                      value={repositoryForm.provider}
                      onChange={(event) =>
                        setRepositoryForm((current) => ({
                          ...current,
                          provider: event.target.value,
                        }))
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option>GitHub</option>
                      <option>GitLab</option>
                      <option>Bitbucket</option>
                      <option>Other</option>
                    </select>
                    <input
                      aria-label="Repository URL"
                      required
                      type="url"
                      placeholder="https://github.com/org/repo"
                      value={repositoryForm.url}
                      onChange={(event) =>
                        setRepositoryForm((current) => ({
                          ...current,
                          url: event.target.value,
                        }))
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      aria-label="Default branch"
                      placeholder="main"
                      value={repositoryForm.defaultBranch}
                      onChange={(event) =>
                        setRepositoryForm((current) => ({
                          ...current,
                          defaultBranch: event.target.value,
                        }))
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="justify-self-start rounded-lg bg-slate-800 px-3 py-2 text-sm font-medium text-white"
                  >
                    Add repository
                  </button>
                </form>
              )}

              <div className="mt-5">
                <h3 className="text-sm font-semibold text-slate-800">Repositories</h3>
                {repositories.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">No repositories linked.</p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {repositories.map((repository) => (
                      <div
                        key={repository._id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-800">
                            {repository.name}
                          </p>
                          <a
                            href={repository.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 block truncate text-xs text-indigo-600"
                          >
                            {repository.provider} · {repository.defaultBranch}
                          </a>
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => removeRepository(repository)}
                            className="text-xs font-medium text-red-600"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">Select a project to view repositories.</p>
          )}
        </div>
      </section>
    </div>
  )
}
