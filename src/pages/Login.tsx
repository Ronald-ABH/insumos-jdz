import { useState, type FormEvent } from 'react'
import { useAuth } from '../lib/AuthContext'
import d1Logo from '../assets/brand/d1-logo.png'
import './Login.css'

export default function Login() {
  const { login } = useAuth()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<'incorrecta' | 'error' | null>(null)
  const [verificando, setVerificando] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setVerificando(true)
    const resultado = await login(password)
    setVerificando(false)
    if (resultado === 'incorrecta') {
      setError('incorrecta')
      setPassword('')
    } else if (resultado === 'error') {
      setError('error')
    }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={handleSubmit}>
        <img src={d1Logo} alt="D1" className="login-logo" />
        <h1>Solicitudes JDZ</h1>
        <p className="login-subtitle">Insumos y Hallazgos BPM / SST</p>

        <label htmlFor="password">Contraseña</label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            setError(null)
          }}
          autoFocus
          placeholder="Ingresa la contraseña"
        />

        {error === 'incorrecta' && <p className="login-error">Contraseña incorrecta</p>}
        {error === 'error' && (
          <p className="login-error">No se pudo verificar la contraseña. Revisa tu conexión e inténtalo de nuevo.</p>
        )}

        <button type="submit" disabled={verificando}>
          {verificando ? 'Verificando...' : 'Entrar'}
        </button>
      </form>
    </div>
  )
}
