import type { Worksheet } from 'exceljs'
import type { Registro, Tienda } from '../types/registro'
import { nombreArchivo } from './constants'

// Exportación a Excel (.xlsx). La librería exceljs es pesada, así que se carga solo
// cuando alguien realmente exporta (import dinámico) y no hace más lento el resto de la app.

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

// Mismos colores que el PDF
const ROJO_D1 = 'FFA80F1C'
const ROSA_D1 = 'FFFDECEB'
const BORDE = { style: 'thin', color: { argb: 'FFD5D9E0' } } as const

async function cargarExcelJS() {
  const modulo = (await import('exceljs')) as unknown as {
    default?: typeof import('exceljs')
  } & typeof import('exceljs')
  return modulo.default ?? modulo
}

export interface ExportarExcelOpciones {
  titulo: string
  columnaInsumo: string
  registros: Registro[]
  filtroMes?: string
  busqueda?: string
}

// "2026-12-14" -> fecha real de Excel (así se puede ordenar y filtrar por fecha)
function isoADate(iso: string | null): Date | null {
  if (!iso) return null
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
}

// Excel no permite : \ / ? * [ ] en el nombre de una hoja, ni más de 31 caracteres
function nombreDeHoja(titulo: string): string {
  return titulo.replace(/[:\\/?*[\]]/g, ' ').trim().slice(0, 31) || 'Datos'
}

function darFormatoEncabezado(hoja: Worksheet, totalColumnas: number) {
  const fila = hoja.getRow(1)
  fila.height = 22
  for (let c = 1; c <= totalColumnas; c++) {
    const celda = fila.getCell(c)
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ROJO_D1 } }
    celda.alignment = { vertical: 'middle', horizontal: 'center' }
    celda.border = { top: BORDE, left: BORDE, bottom: BORDE, right: BORDE }
  }
  hoja.views = [{ state: 'frozen', ySplit: 1 }]
  hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: totalColumnas } }
}

function darFormatoFilaDeDatos(hoja: Worksheet, numeroFila: number, totalColumnas: number) {
  const fila = hoja.getRow(numeroFila)
  const zebra = numeroFila % 2 === 1 // filas impares (a partir de la 3) con fondo suave
  for (let c = 1; c <= totalColumnas; c++) {
    const celda = fila.getCell(c)
    celda.border = { top: BORDE, left: BORDE, bottom: BORDE, right: BORDE }
    celda.alignment = { ...celda.alignment, vertical: 'middle' }
    if (zebra) celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ROSA_D1 } }
  }
}

export async function generarExcelRegistros({
  titulo,
  columnaInsumo,
  registros,
  filtroMes,
  busqueda,
}: ExportarExcelOpciones): Promise<Uint8Array> {
  const ExcelJS = await cargarExcelJS()
  const libro = new ExcelJS.Workbook()
  libro.creator = 'Insumos JDZ'
  libro.created = new Date()

  const hoja = libro.addWorksheet(nombreDeHoja(titulo))
  hoja.columns = [
    { header: 'Mes', key: 'mes', width: 13 },
    { header: 'CECO', key: 'ceco', width: 14 },
    { header: 'Tienda', key: 'tienda', width: 32 },
    { header: 'Cant.', key: 'cantidad', width: 8 },
    { header: columnaInsumo, key: 'insumo', width: 44 },
    { header: 'Fecha envío', key: 'fecha', width: 14 },
    { header: 'Evidencia', key: 'evidencia', width: 13 },
  ]
  const totalColumnas = 7

  registros.forEach((r, i) => {
    const fila = hoja.addRow({
      mes: r.mes,
      ceco: r.ceco ?? null,
      tienda: r.tienda,
      cantidad: r.cantidad,
      insumo: r.insumo,
      fecha: isoADate(r.fecha_envio),
      evidencia: null,
    })
    const numeroFila = i + 2
    darFormatoFilaDeDatos(hoja, numeroFila, totalColumnas)

    fila.getCell('insumo').alignment = { vertical: 'middle', wrapText: true }
    fila.getCell('tienda').alignment = { vertical: 'middle', wrapText: true }
    fila.getCell('cantidad').alignment = { vertical: 'middle', horizontal: 'center' }

    const celdaFecha = fila.getCell('fecha')
    celdaFecha.numFmt = 'dd/mm/yyyy'
    celdaFecha.alignment = { vertical: 'middle', horizontal: 'center' }

    const celdaEvidencia = fila.getCell('evidencia')
    celdaEvidencia.alignment = { vertical: 'middle', horizontal: 'center' }
    if (r.evidencia_url) {
      celdaEvidencia.value = { text: 'Ver foto', hyperlink: r.evidencia_url }
      celdaEvidencia.font = { color: { argb: 'FFD81324' }, underline: true }
    }
  })

  darFormatoEncabezado(hoja, totalColumnas)

  // Segunda hoja con el contexto de la exportación (en el PDF va en el subtítulo)
  const info = libro.addWorksheet('Información')
  info.columns = [
    { key: 'dato', width: 18 },
    { key: 'valor', width: 60 },
  ]
  info.addRow({ dato: 'Reporte', valor: titulo })
  info.addRow({
    dato: 'Generado',
    valor: new Date().toLocaleString('es-CO', {
      timeZone: 'America/Bogota',
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
  })
  info.addRow({ dato: 'Registros', valor: registros.length })
  if (filtroMes && filtroMes !== 'TODOS') info.addRow({ dato: 'Filtro', valor: filtroMes })
  if (busqueda) info.addRow({ dato: 'Filtro adicional', valor: busqueda })
  info.getColumn('dato').font = { bold: true }
  info.getColumn('valor').alignment = { horizontal: 'left' }

  return new Uint8Array(await libro.xlsx.writeBuffer())
}

export async function generarExcelCatalogoTiendas(tiendas: Tienda[]): Promise<Uint8Array> {
  const ExcelJS = await cargarExcelJS()
  const libro = new ExcelJS.Workbook()
  libro.creator = 'Insumos JDZ'
  libro.created = new Date()

  const hoja = libro.addWorksheet('Tiendas')
  hoja.columns = [
    { header: 'Tienda', key: 'nombre', width: 34 },
    { header: 'CECO', key: 'ceco', width: 14 },
    { header: 'Zona', key: 'zona', width: 18 },
    { header: 'Jefe de zona', key: 'jdz', width: 26 },
  ]
  const ordenadas = [...tiendas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  ordenadas.forEach((t, i) => {
    hoja.addRow({ nombre: t.nombre, ceco: t.ceco ?? null, zona: t.zona ?? null, jdz: t.jdz ?? null })
    darFormatoFilaDeDatos(hoja, i + 2, 4)
  })
  darFormatoEncabezado(hoja, 4)

  return new Uint8Array(await libro.xlsx.writeBuffer())
}

function descargar(contenido: Uint8Array<ArrayBuffer>, nombre: string) {
  const blob = new Blob([contenido], { type: MIME_XLSX })
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportarExcel(opciones: ExportarExcelOpciones): Promise<void> {
  const contenido = await generarExcelRegistros(opciones)
  descargar(contenido as Uint8Array<ArrayBuffer>, nombreArchivo(opciones.titulo, 'xlsx'))
}

export async function exportarCatalogoTiendasExcel(tiendas: Tienda[]): Promise<void> {
  const contenido = await generarExcelCatalogoTiendas(tiendas)
  descargar(contenido as Uint8Array<ArrayBuffer>, nombreArchivo('catalogo de tiendas', 'xlsx'))
}
