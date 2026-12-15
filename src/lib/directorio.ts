import type { Tienda } from '../types/registro'
import { actualizarTienda, crearTiendasLote } from './api'
import { leerHojaComoTabla, listarHojas } from './excelImport'

// ---------------------------------------------------------------------------
// Lectura del directorio (Excel) y comparación con el catálogo de tiendas.
//
// La llave para reconocer una tienda es su CECO ("CENTRO DE COSTO SAP"), porque
// el nombre sí cambia entre directorios (ej. "CAQ COLONOS" -> "CAQ VERSALLES /COLONOS").
// Del directorio se toman 4 datos por tienda: nombre, CECO, zona (IBAGUE, TOLIMA NORTE,
// NEIVA...; es la columna ZONA, no el departamento) y jefe de zona.
// ---------------------------------------------------------------------------

export interface FilaDirectorio {
  filaExcel: number
  nombre: string
  ceco: string
  zona: string | null
  jdz: string | null
}

export interface TiendaCerrada {
  filaExcel: number
  nombre: string
  ceco: string
}

export interface DirectorioLeido {
  hoja: string
  filas: FilaDirectorio[]
  cerradas: TiendaCerrada[]
  advertencias: string[]
}

type CampoCatalogo = 'nombre' | 'ceco' | 'zona' | 'jdz'

export interface CambioTienda {
  tienda: Tienda
  campos: { campo: CampoCatalogo; antes: string | null; despues: string }[]
}

export interface ConflictoDirectorio {
  fila: FilaDirectorio
  motivo: string
}

export interface PlanDirectorio {
  nuevas: FilaDirectorio[]
  cambios: CambioTienda[]
  sinCambios: number
  conflictos: ConflictoDirectorio[]
  /** Tiendas que están en el catálogo pero no aparecen en el directorio. No se tocan. */
  ausentes: Tienda[]
}

export interface ResultadoAplicar {
  creadas: number
  actualizadas: number
  errores: string[]
}

export function mensajeDeError(err: unknown, porDefecto = 'Ocurrió un error inesperado.'): string {
  if (err instanceof Error) return err.message
  // Los errores de Supabase son objetos planos con `message`
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message
  }
  return porDefecto
}

function limpiar(valor: string | undefined): string {
  return (valor ?? '').replace(/\s+/g, ' ').trim()
}

// Para comparar: sin tildes, mayúsculas y espacios normalizados.
function clave(valor: string): string {
  return limpiar(valor)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
}

interface ColumnasDirectorio {
  nombre: number
  ceco: number
  jdz: number | null
  zona: number | null
}

// Busca en una fila los encabezados del directorio. Devuelve null si no es una fila de encabezados.
function detectarColumnas(fila: string[]): ColumnasDirectorio | null {
  const encabezados = fila.map((c) => clave(c ?? ''))
  const nombre = encabezados.indexOf('TIENDA')
  let ceco = encabezados.indexOf('CENTRO DE COSTO SAP')
  if (ceco === -1) ceco = encabezados.indexOf('CECO')
  if (nombre === -1 || ceco === -1) return null
  const jdz = encabezados.indexOf('JEFE DE ZONA')
  const zona = encabezados.indexOf('ZONA')
  return { nombre, ceco, jdz: jdz === -1 ? null : jdz, zona: zona === -1 ? null : zona }
}

function limpiarZona(valor: string): string | null {
  const v = limpiar(valor).toUpperCase()
  if (!v || v === '#N/A') return null
  return v
}

function limpiarJdz(valor: string): string | null {
  const v = limpiar(valor).toUpperCase()
  if (!v || v === '#N/A' || v === 'JEFE DE ZONA') return null
  return v
}

export async function leerDirectorio(buffer: ArrayBuffer): Promise<DirectorioLeido> {
  const hojas = await listarHojas(buffer)
  if (hojas.length === 0) throw new Error('No se encontraron hojas en este archivo.')

  for (const hoja of hojas) {
    const tabla = await leerHojaComoTabla(buffer, hoja.path)

    let filaEncabezado = -1
    let columnas: ColumnasDirectorio | null = null
    for (let i = 0; i < Math.min(tabla.length, 25); i++) {
      const detectadas = tabla[i] ? detectarColumnas(tabla[i]) : null
      if (detectadas) {
        filaEncabezado = i
        columnas = detectadas
        break
      }
    }
    if (!columnas) continue

    const filas: FilaDirectorio[] = []
    const cerradas: TiendaCerrada[] = []
    const advertencias: string[] = []
    const cecosVistos = new Set<string>()
    const nombresVistos = new Set<string>()

    if (columnas.zona === null) advertencias.push('El directorio no tiene columna ZONA: no se actualizará la zona.')
    if (columnas.jdz === null) advertencias.push('El directorio no tiene columna JEFE DE ZONA: no se actualizará el jefe de zona.')

    let enCierre = false
    let columnasCierre: ColumnasDirectorio | null = null

    for (let i = filaEncabezado + 1; i < tabla.length; i++) {
      const fila = tabla[i] ?? []
      const numeroExcel = i + 1

      // Debajo de "CIERRE DE TIENDAS" el directorio lista las tiendas que cerraron (con otro orden de columnas)
      if (fila.some((c) => clave(c ?? '') === 'CIERRE DE TIENDAS')) {
        enCierre = true
        columnasCierre = null
        continue
      }

      if (enCierre) {
        if (!columnasCierre) {
          columnasCierre = detectarColumnas(fila)
          continue
        }
        const ceco = limpiar(fila[columnasCierre.ceco]).toUpperCase()
        const nombre = limpiar(fila[columnasCierre.nombre])
        if (ceco && nombre) cerradas.push({ filaExcel: numeroExcel, nombre, ceco })
        continue
      }

      const nombre = limpiar(fila[columnas.nombre])
      const ceco = limpiar(fila[columnas.ceco]).toUpperCase()
      if (!nombre && !ceco) continue
      if (clave(nombre) === 'TIENDA') continue // encabezado repetido
      if (!nombre || !ceco) {
        advertencias.push(`Fila ${numeroExcel}: falta ${!nombre ? 'el nombre de la tienda' : 'el CECO'}; se ignoró.`)
        continue
      }
      if (cecosVistos.has(clave(ceco))) {
        advertencias.push(`Fila ${numeroExcel}: el CECO ${ceco} está repetido en el directorio; se ignoró (${nombre}).`)
        continue
      }
      if (nombresVistos.has(clave(nombre))) {
        advertencias.push(`Fila ${numeroExcel}: el nombre "${nombre}" está repetido en el directorio; se ignoró.`)
        continue
      }

      let zona = columnas.zona === null ? null : limpiarZona(fila[columnas.zona])
      let zonaAvisada = false
      // Una zona no lleva números: si hay uno, la celda trae otra cosa (ej. una dirección)
      if (zona && /\d/.test(zona)) {
        advertencias.push(`Fila ${numeroExcel} (${nombre}): la zona "${zona}" no parece válida; no se actualiza la zona.`)
        zona = null
        zonaAvisada = true
      }
      const jdz = columnas.jdz === null ? null : limpiarJdz(fila[columnas.jdz])

      // Avisar para que se pueda corregir el directorio (ej. una celda con #N/A)
      if (columnas.zona !== null && !zona && !zonaAvisada) {
        advertencias.push(`Fila ${numeroExcel} (${nombre}): el directorio no trae una zona válida; no se actualiza la zona.`)
      }
      if (columnas.jdz !== null && !jdz) {
        advertencias.push(`Fila ${numeroExcel} (${nombre}): el directorio no trae jefe de zona; no se actualiza.`)
      }

      cecosVistos.add(clave(ceco))
      nombresVistos.add(clave(nombre))
      filas.push({ filaExcel: numeroExcel, nombre, ceco, zona, jdz })
    }

    if (filas.length === 0) continue
    return { hoja: hoja.nombre, filas, cerradas, advertencias }
  }

  throw new Error(
    'No encontré en el archivo una hoja con las columnas "CENTRO DE COSTO SAP" y "TIENDA". ¿Es el directorio de tiendas?'
  )
}

export function compararConCatalogo(directorio: FilaDirectorio[], catalogo: Tienda[]): PlanDirectorio {
  const porCeco = new Map<string, Tienda>()
  const porNombre = new Map<string, Tienda>()
  for (const t of catalogo) {
    if (t.ceco) porCeco.set(clave(t.ceco), t)
    porNombre.set(clave(t.nombre), t)
  }

  const nuevas: FilaDirectorio[] = []
  const cambios: CambioTienda[] = []
  const conflictos: ConflictoDirectorio[] = []
  const usadas = new Set<string>()
  let sinCambios = 0

  for (const fila of directorio) {
    let existente = porCeco.get(clave(fila.ceco))

    if (!existente) {
      const mismoNombre = porNombre.get(clave(fila.nombre))
      if (mismoNombre && !mismoNombre.ceco) {
        existente = mismoNombre // es la misma tienda, solo le faltaba el CECO
      } else if (mismoNombre) {
        conflictos.push({
          fila,
          motivo: `Ya existe una tienda con ese nombre y otro CECO (${mismoNombre.ceco}).`,
        })
        usadas.add(mismoNombre.id)
        continue
      }
    }

    if (!existente) {
      nuevas.push(fila)
      continue
    }

    usadas.add(existente.id)
    const campos: CambioTienda['campos'] = []

    if (existente.nombre !== fila.nombre) {
      const otra = porNombre.get(clave(fila.nombre))
      if (otra && otra.id !== existente.id) {
        conflictos.push({ fila, motivo: `El nombre nuevo ya lo usa otra tienda del catálogo ("${otra.nombre}").` })
        continue
      }
      campos.push({ campo: 'nombre', antes: existente.nombre, despues: fila.nombre })
    }
    if ((existente.ceco ?? '') !== fila.ceco) {
      campos.push({ campo: 'ceco', antes: existente.ceco, despues: fila.ceco })
    }
    // Si el directorio trae la celda vacía no se borra lo que ya hay en el catálogo
    if (fila.zona && (existente.zona ?? '') !== fila.zona) {
      campos.push({ campo: 'zona', antes: existente.zona, despues: fila.zona })
    }
    if (fila.jdz && (existente.jdz ?? '') !== fila.jdz) {
      campos.push({ campo: 'jdz', antes: existente.jdz, despues: fila.jdz })
    }

    if (campos.length === 0) sinCambios += 1
    else cambios.push({ tienda: existente, campos })
  }

  const ausentes = catalogo.filter((t) => !usadas.has(t.id))
  return { nuevas, cambios, sinCambios, conflictos, ausentes }
}

function dividir<T>(items: T[], tamano: number): T[][] {
  const grupos: T[][] = []
  for (let i = 0; i < items.length; i += tamano) grupos.push(items.slice(i, i + tamano))
  return grupos
}

export async function aplicarPlan(
  plan: PlanDirectorio,
  onProgreso?: (mensaje: string) => void
): Promise<ResultadoAplicar> {
  const errores: string[] = []
  let creadas = 0
  let actualizadas = 0

  const filasNuevas = plan.nuevas.map((f) => ({ nombre: f.nombre, ceco: f.ceco, zona: f.zona, jdz: f.jdz }))
  for (const grupo of dividir(filasNuevas, 50)) {
    onProgreso?.(`Agregando tiendas nuevas (${creadas} de ${filasNuevas.length})...`)
    try {
      creadas += await crearTiendasLote(grupo)
    } catch {
      // Si el lote falla, se intenta una por una para saber cuál es la problemática
      for (const t of grupo) {
        try {
          creadas += await crearTiendasLote([t])
        } catch (err) {
          errores.push(`No se pudo agregar "${t.nombre}": ${mensajeDeError(err)}`)
        }
      }
    }
  }

  let hechas = 0
  for (const grupo of dividir(plan.cambios, 8)) {
    onProgreso?.(`Actualizando tiendas (${hechas} de ${plan.cambios.length})...`)
    const resultados = await Promise.allSettled(
      grupo.map((c) => {
        const cambios: Partial<Record<CampoCatalogo, string>> = {}
        for (const campo of c.campos) cambios[campo.campo] = campo.despues
        return actualizarTienda(c.tienda.id, cambios)
      })
    )
    resultados.forEach((r, i) => {
      hechas += 1
      if (r.status === 'fulfilled') actualizadas += 1
      else errores.push(`No se pudo actualizar "${grupo[i].tienda.nombre}": ${mensajeDeError(r.reason)}`)
    })
  }

  return { creadas, actualizadas, errores }
}
