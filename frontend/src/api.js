import axios from 'axios'

// Axios instance для работы с backend.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE,
})

// Interceptor: автоматически добавляем JWT из localStorage в Authorization.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth_token')
  if (token) {
    config.headers = config.headers ?? {}
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export default api
