import { useState, type FormEvent } from 'react'
import { cambiarContrasena, ErrorCambioContrasena, LARGO_MINIMO } from '../lib/acceso'

export default function CambiarContrasena() {
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setMensaje(null)
    setError(null)

    if (nueva.length < LARGO_MINIMO) {
      setError(`La contraseña nueva debe tener al menos ${LARGO_MINIMO} caracteres.`)
      return
    }
    if (nueva !== confirmar) {
      setError('La confirmación no coincide con la contraseña nueva.')
      return
    }
    if (nueva === actual) {
      setError('La contraseña nueva debe ser distinta de la actual.')
      return
    }

    setGuardando(true)
    try {
      await cambiarContrasena(actual, nueva)
      setActual('')
      setNueva('')
      setConfirmar('')
      setMensaje('Contraseña cambiada. Úsala la próxima vez que entres.')
    } catch (err) {
      setError(err instanceof ErrorCambioContrasena ? err.message : 'No se pudo cambiar la contraseña.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="config-card">
      <h2>Cambiar contraseña</h2>
      <p className="config-texto">
        Es la contraseña que se pide al entrar a la app. Quienes ya estén dentro no se desconectan hasta
        que cierren sesión.
      </p>

      <form onSubmit={handleSubmit} className="config-form">
        <label htmlFor="clave-actual">Contraseña actual</label>
        <input
          id="clave-actual"
          type="password"
          autoComplete="current-password"
          value={actual}
          onChange={(e) => setActual(e.target.value)}
          required
        />

        <label htmlFor="clave-nueva">Contraseña nueva</label>
        <input
          id="clave-nueva"
          type="password"
          autoComplete="new-password"
          minLength={LARGO_MINIMO}
          placeholder={`Mínimo ${LARGO_MINIMO} caracteres`}
          value={nueva}
          onChange={(e) => setNueva(e.target.value)}
          required
        />

        <label htmlFor="clave-confirmar">Repite la contraseña nueva</label>
        <input
          id="clave-confirmar"
          type="password"
          autoComplete="new-password"
          value={confirmar}
          onChange={(e) => setConfirmar(e.target.value)}
          required
        />

        {mensaje && <p className="config-mensaje">{mensaje}</p>}
        {error && <p className="config-error">{error}</p>}

        <button type="submit" className="btn-primary" disabled={guardando}>
          {guardando ? 'Guardando...' : 'Cambiar contraseña'}
        </button>
      </form>
    </div>
  )
}
