import { useEffect, useState } from 'react'
import { http } from '../../api/http.js'
import { AuthContext } from './auth-context.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(
    () => Boolean(localStorage.getItem('nexops_token')),
  )

  useEffect(() => {
    const token = localStorage.getItem('nexops_token')
    if (!token) {
      return
    }

    http
      .get('/auth/me')
      .then((response) => setUser(response.data.data.user))
      .catch(() => {
        localStorage.removeItem('nexops_token')
        localStorage.removeItem('nexops_user')
        setUser(null)
      })
      .finally(() => setLoading(false))
  }, [])

  async function login(email, password) {
    const response = await http.post('/auth/login', { email, password })
    const { token, user: authenticatedUser } = response.data.data
    localStorage.setItem('nexops_token', token)
    localStorage.setItem('nexops_user', JSON.stringify(authenticatedUser))
    setUser(authenticatedUser)
  }

  function logout() {
    localStorage.removeItem('nexops_token')
    localStorage.removeItem('nexops_user')
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
