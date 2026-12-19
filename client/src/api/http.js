import axios from 'axios'

export const http = axios.create({
  baseURL: '/api/v1',
  timeout: 5000,
})

http.interceptors.request.use((config) => {
  const token = localStorage.getItem('nexops_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

http.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('nexops_token')
      localStorage.removeItem('nexops_user')
      if (window.location.pathname !== '/login') {
        window.location.assign('/login')
      }
    }
    return Promise.reject(error)
  },
)
