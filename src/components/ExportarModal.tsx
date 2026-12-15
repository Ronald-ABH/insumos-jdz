import { useMemo, useState } from 'react'
import { MESES } from '../lib/constants'
import { exportarExcel } from '../lib/excel'
import { mensajeDeError } from '../lib/directorio'
import { exportarPDF } from '../lib/pdf'
import type { Registro } from '../types/registro'
import './ExportarModal.css'

interface Props {
  titulo: string
  columnaInsumo: string
  todos: Registro[]
  filtrados: Registro[]
  filtroMes: string
  busqueda: string
  onClose: () => void
}

type Alcance = 'filtros' | 'todos' | 'meses'
type Evidencia = 'TODOS' | 'CON' | 'SIN'
type Formato = 'pdf' | 'excel'

export default function ExportarModal({
  titulo,
  columnaInsumo,
  todos,
  filtrados,
  filtroMes,
  busqueda,
  onClose,
}: Props) {
  const [formato, setFormato] = useState<Formato>('pdf')
  const [generando, setGenerando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [alcance, setAlcance] = useState<Alcance>('filtros')
  const [mesesElegidos, setMesesElegidos] = useState<string[]>([])
  const [evidencia, setEvidencia] = useState<Evidencia>('TODOS')
  const [insumosElegidos, setInsumosElegidos] = useState<string[]>([])
  const [buscarInsumo, setBuscarInsumo] = useState('')

  const insumosDisponibles = useMemo(
    () => Array.from(new Set(todos.map((r) => r.insumo))).sort((a, b) => a.localeCompare(b)),
    [todos]
  )

  const insumosVisibles = useMemo(() => {
    const q = buscarInsumo.trim().toLowerCase()
    if (!q) return insumosDisponibles
    return insumosDisponibles.filter((i) => i.toLowerCase().includes(q))
  }, [insumosDisponibles, buscarInsumo])

  const toggleMes = (mes: string) => {
    setMesesElegidos((prev) => (prev.includes(mes) ? prev.filter((m) => m !== mes) : [...prev, mes]))
  }

  const toggleInsumo = (insumo: string) => {
    setInsumosElegidos((prev) =>
      prev.includes(insumo) ? prev.filter((i) => i !== insumo) : [...prev, insumo]
    )
  }

  const seleccionFinal = useMemo(() => {
    let base = alcance === 'filtros' ? filtrados : todos
    if (alcance === 'meses' && mesesElegidos.length > 0) {
      base = base.filter((r) => mesesElegidos.includes(r.mes))
    }
    if (alcance !== 'filtros') {
      if (evidencia === 'CON') base = base.filter((r) => !!r.evidencia_url)
      if (evidencia === 'SIN') base = base.filter((r) => !r.evidencia_url)
    }
    if (insumosElegidos.length > 0) base = base.filter((r) => insumosElegidos.includes(r.insumo))
    return base
  }, [alcance, mesesElegidos, evidencia, insumosElegidos, todos, filtrados])

  const generar = async () => {
    let opciones: Parameters<typeof exportarPDF>[0]

    if (alcance === 'filtros' && insumosElegidos.length === 0) {
      opciones = { titulo, columnaInsumo, registros: filtrados, filtroMes, busqueda }
    } else {
      const notas: string[] = []
      if (alcance === 'meses' && mesesElegidos.length > 0) notas.push(`Meses: ${mesesElegidos.join(', ')}`)
      if (evidencia !== 'TODOS') notas.push(`Evidencia: ${evidencia === 'CON' ? 'con foto' : 'sin foto'}`)
      if (insumosElegidos.length > 0) notas.push(`${columnaInsumo}: ${insumosElegidos.join(', ')}`)

      opciones = {
        titulo,
        columnaInsumo,
        registros: seleccionFinal,
        filtroMes: notas[0],
        busqueda: notas.slice(1).join(' · ') || undefined,
      }
    }

    setError(null)
    setGenerando(true)
    try {
      if (formato === 'excel') await exportarExcel(opciones)
      else exportarPDF(opciones)
      onClose()
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo generar el archivo.'))
      setGenerando(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card exportar-card" onClick={(e) => e.stopPropagation()}>
        <h2>Exportar</h2>

        <div className="exportar-formato" role="radiogroup" aria-label="Formato del archivo">
          <label className={`exportar-formato-opcion ${formato === 'pdf' ? 'activa' : ''}`}>
            <input type="radio" name="formato" checked={formato === 'pdf'} onChange={() => setFormato('pdf')} />
            PDF
          </label>
          <label className={`exportar-formato-opcion ${formato === 'excel' ? 'activa' : ''}`}>
            <input type="radio" name="formato" checked={formato === 'excel'} onChange={() => setFormato('excel')} />
            Excel
          </label>
        </div>

        <div className="exportar-opciones">
          <label className="exportar-radio">
            <input type="radio" checked={alcance === 'filtros'} onChange={() => setAlcance('filtros')} />
            Usar lo que estoy viendo ahora ({filtrados.length} registro(s))
          </label>

          <label className="exportar-radio">
            <input type="radio" checked={alcance === 'todos'} onChange={() => setAlcance('todos')} />
            Todos los registros ({todos.length})
          </label>

          <label className="exportar-radio">
            <input type="radio" checked={alcance === 'meses'} onChange={() => setAlcance('meses')} />
            Elegir meses específicos
          </label>

          {alcance === 'meses' && (
            <div className="exportar-meses">
              {MESES.map((m) => (
                <label key={m} className="exportar-mes-chip">
                  <input type="checkbox" checked={mesesElegidos.includes(m)} onChange={() => toggleMes(m)} />
                  {m}
                </label>
              ))}
            </div>
          )}

          {alcance !== 'filtros' && (
            <label className="exportar-campo">
              Evidencia
              <select value={evidencia} onChange={(e) => setEvidencia(e.target.value as Evidencia)}>
                <option value="TODOS">Con o sin evidencia</option>
                <option value="CON">Solo con evidencia</option>
                <option value="SIN">Solo sin evidencia</option>
              </select>
            </label>
          )}

          <label className="exportar-campo">
            {columnaInsumo} específicos <span className="opcional">(opcional, deja vacío para incluir todos)</span>
            <input
              type="text"
              className="exportar-buscar-insumo"
              placeholder={`Buscar ${columnaInsumo.toLowerCase()}...`}
              value={buscarInsumo}
              onChange={(e) => setBuscarInsumo(e.target.value)}
            />
            <div className="exportar-insumos-lista">
              {insumosVisibles.length === 0 && <p className="exportar-insumos-vacio">Sin coincidencias.</p>}
              {insumosVisibles.map((i) => (
                <label key={i} className="exportar-insumo-item">
                  <input type="checkbox" checked={insumosElegidos.includes(i)} onChange={() => toggleInsumo(i)} />
                  {i}
                </label>
              ))}
            </div>
            {insumosElegidos.length > 0 && (
              <span className="exportar-insumos-contador">{insumosElegidos.length} seleccionado(s)</span>
            )}
          </label>
        </div>

        <p className="exportar-resumen">Se exportarán {seleccionFinal.length} registro(s).</p>
        {error && <p className="exportar-error">{error}</p>}

        <div className="modal-actions">
          <button className="btn-secondary" onClick={onClose} disabled={generando}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={generar} disabled={seleccionFinal.length === 0 || generando}>
            {generando ? 'Generando...' : formato === 'excel' ? 'Generar Excel' : 'Generar PDF'}
          </button>
        </div>
      </div>
    </div>
  )
}
