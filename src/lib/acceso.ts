import { supabase } from './supabaseClient'

// Contraseña inicial (la de Vercel). Solo se usa mientras nadie haya cambiado la contraseña desde la app.
const CLAVE_INICIAL = import.meta.env.VITE_APP_PASSWORD as string | undefined

export const LARGO_MINIMO = 6

export type ResultadoVerificacion = 'ok' | 'incorrecta' | 'error'

interface ErrorRpc {
  code?: string
  message?: string
}

// Pasa cuando todavía no se ha ejecutado supabase/migration_acceso.sql
function funcionNoInstalada(error: ErrorRpc): boolean {
  return error.code === 'PGRST202' || error.code === '42883'
}

function esLaInicial(clave: string): ResultadoVerificacion {
  return CLAVE_INICIAL !== undefined && clave === CLAVE_INICIAL ? 'ok' : 'incorrecta'
}

export async function verificarContrasena(clave: string): Promise<ResultadoVerificacion> {
  const { data, error } = await supabase.rpc('verificar_contrasena', { p_clave: clave })

  if (error) {
    // Sin el script de Supabase la app sigue funcionando como antes, con la contraseña de Vercel
    if (funcionNoInstalada(error)) return esLaInicial(clave)
    return 'error'
  }
  // null = nadie ha cambiado la contraseña todavía
  if (data === null) return esLaInicial(clave)
  return data === true ? 'ok' : 'incorrecta'
}

export class ErrorCambioContrasena extends Error {}

export async function cambiarContrasena(actual: string, nueva: string): Promise<void> {
  if (nueva.length < LARGO_MINIMO) {
    throw new ErrorCambioContrasena(`La contraseña nueva debe tener al menos ${LARGO_MINIMO} caracteres.`)
  }

  const verificacion = await verificarContrasena(actual)
  if (verificacion === 'incorrecta') throw new ErrorCambioContrasena('La contraseña actual no es correcta.')
  if (verificacion === 'error') {
    throw new ErrorCambioContrasena('No se pudo verificar la contraseña actual. Revisa tu conexión e inténtalo de nuevo.')
  }

  const { error } = await supabase.rpc('cambiar_contrasena', { p_actual: actual, p_nueva: nueva })
  if (!error) return

  if (funcionNoInstalada(error)) {
    throw new ErrorCambioContrasena(
      'Falta un paso en Supabase: ejecuta el archivo supabase/migration_acceso.sql en el SQL Editor y vuelve a intentarlo.'
    )
  }
  if (error.message?.includes('CLAVE_ACTUAL_INCORRECTA')) {
    throw new ErrorCambioContrasena('La contraseña actual no es correcta.')
  }
  if (error.message?.includes('CLAVE_NUEVA_CORTA')) {
    throw new ErrorCambioContrasena(`La contraseña nueva debe tener al menos ${LARGO_MINIMO} caracteres.`)
  }
  throw new ErrorCambioContrasena('No se pudo cambiar la contraseña. Inténtalo de nuevo.')
}
