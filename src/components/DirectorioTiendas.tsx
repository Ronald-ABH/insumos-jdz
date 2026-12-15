import { useRef, useState } from 'react'
import { listarTiendas } from '../lib/api'
import {
  aplicarPlan,
  compararConCatalogo,
  leerDirectorio,
  mensajeDeError,
  type DirectorioLeido,
  type PlanDirectorio,
  type ResultadoAplicar,
} from '../lib/directorio'
import { exportarCatalogoTiendasExcel } from '../lib/excel'

const ETIQUETA_CAMPO = { nombre: 'Nombre', ceco: 'CECO', zona: 'Zona', jdz: 'Jefe de zona' } as const

type Estado =
  | { paso: 'inicio' }
  | { paso: 'trabajando'; mensaje: string }
  | { paso: 'revisar'; archivo: string; directorio: DirectorioLeido; plan: PlanDirectorio }
  | { paso: 'listo'; resultado: ResultadoAplicar }

export default function DirectorioTiendas() {
  const [estado, setEstado] = useState<Estado>({ paso: 'inicio' })
  const [error, setError] = useState<string | null>(null)
  const inputArchivo = useRef<HTMLInputElement>(null)

  const handleArchivo = async (file: File | null) => {
    if (!file) return
    setError(null)
    setEstado({ paso: 'trabajando', mensaje: 'Leyendo el directorio...' })
    try {
      const directorio = await leerDirectorio(await file.arrayBuffer())
      setEstado({ paso: 'trabajando', mensaje: 'Comparando con el catálogo actual...' })
      const catalogo = await listarTiendas()
      setEstado({
        paso: 'revisar',
        archivo: file.name,
        directorio,
        plan: compararConCatalogo(directorio.filas, catalogo),
      })
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo leer el archivo. ¿Es un .xlsx válido?'))
      setEstado({ paso: 'inicio' })
    } finally {
      if (inputArchivo.current) inputArchivo.current.value = ''
    }
  }

  const aplicar = async (plan: PlanDirectorio) => {
    setError(null)
    setEstado({ paso: 'trabajando', mensaje: 'Guardando cambios...' })
    try {
      const resultado = await aplicarPlan(plan, (mensaje) => setEstado({ paso: 'trabajando', mensaje }))
      setEstado({ paso: 'listo', resultado })
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudieron guardar los cambios.'))
      setEstado({ paso: 'inicio' })
    }
  }

  const descargarCatalogo = async () => {
    setError(null)
    setEstado({ paso: 'trabajando', mensaje: 'Generando el Excel...' })
    try {
      await exportarCatalogoTiendasExcel(await listarTiendas())
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo generar el Excel.'))
    } finally {
      setEstado({ paso: 'inicio' })
    }
  }

  const trabajando = estado.paso === 'trabajando'

  return (
    <div className="config-card ancha">
      <h2>Directorio de tiendas</h2>
      <p className="config-texto">
        Carga aquí el directorio nuevo (Excel) cada vez que cambie. Se agregan las tiendas nuevas y se
        actualizan el nombre, la zona y el jefe de zona de las que ya existen, reconociéndolas por su CECO.
        Antes de guardar vas a ver un resumen de lo que cambiaría.
      </p>

      <div className="directorio-acciones">
        <button className="btn-primary" onClick={() => inputArchivo.current?.click()} disabled={trabajando}>
          Cargar directorio (Excel)
        </button>
        <button className="btn-secondary" onClick={descargarCatalogo} disabled={trabajando}>
          Descargar catálogo actual (Excel)
        </button>
        <input
          ref={inputArchivo}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          onChange={(e) => handleArchivo(e.target.files?.[0] ?? null)}
        />
      </div>

      {error && <p className="config-error">{error}</p>}
      {estado.paso === 'trabajando' && <p className="config-texto">{estado.mensaje}</p>}

      {estado.paso === 'revisar' && <Revision estado={estado} onAplicar={aplicar} onCancelar={() => setEstado({ paso: 'inicio' })} />}

      {estado.paso === 'listo' && (
        <div>
          <p className="config-mensaje">
            Listo: {estado.resultado.creadas} tienda(s) nueva(s) y {estado.resultado.actualizadas} actualizada(s).
          </p>
          {estado.resultado.errores.length > 0 && (
            <details className="directorio-detalle" open>
              <summary>No se pudieron guardar {estado.resultado.errores.length}</summary>
              <ul>
                {estado.resultado.errores.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  )
}

function Revision({
  estado,
  onAplicar,
  onCancelar,
}: {
  estado: Extract<Estado, { paso: 'revisar' }>
  onAplicar: (plan: PlanDirectorio) => void
  onCancelar: () => void
}) {
  const { plan, directorio, archivo } = estado
  const hayCambios = plan.nuevas.length + plan.cambios.length > 0

  return (
    <div>
      <p className="config-texto" style={{ marginBottom: 0 }}>
        {archivo} · hoja “{directorio.hoja}” · {directorio.filas.length} tiendas activas leídas
      </p>

      <div className="directorio-resumen">
        <div className={`directorio-dato ${plan.nuevas.length ? 'destacado' : ''}`}>
          <strong>{plan.nuevas.length}</strong>nuevas
        </div>
        <div className={`directorio-dato ${plan.cambios.length ? 'destacado' : ''}`}>
          <strong>{plan.cambios.length}</strong>con cambios
        </div>
        <div className="directorio-dato">
          <strong>{plan.sinCambios}</strong>sin cambios
        </div>
        <div className="directorio-dato">
          <strong>{plan.ausentes.length}</strong>no están en el directorio
        </div>
      </div>

      {plan.nuevas.length > 0 && (
        <details className="directorio-detalle">
          <summary>Tiendas nuevas ({plan.nuevas.length})</summary>
          <ul>
            {plan.nuevas.map((f) => (
              <li key={f.ceco}>
                {f.nombre} · {f.ceco}
                {f.zona ? ` · ${f.zona}` : ''}
                {f.jdz ? ` · ${f.jdz}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}

      {plan.cambios.length > 0 && (
        <details className="directorio-detalle">
          <summary>Cambios en tiendas existentes ({plan.cambios.length})</summary>
          <ul>
            {plan.cambios.map((c) => (
              <li key={c.tienda.id}>
                <strong>{c.tienda.nombre}</strong>:{' '}
                {c.campos.map((campo, i) => (
                  <span key={campo.campo}>
                    {i > 0 && '; '}
                    {ETIQUETA_CAMPO[campo.campo]} <span className="antes">{campo.antes ?? '—'}</span> → {campo.despues}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </details>
      )}

      {plan.conflictos.length > 0 && (
        <details className="directorio-detalle" open>
          <summary>Se omitirán por conflicto ({plan.conflictos.length})</summary>
          <ul>
            {plan.conflictos.map((c) => (
              <li key={c.fila.ceco}>
                {c.fila.nombre} ({c.fila.ceco}): {c.motivo}
              </li>
            ))}
          </ul>
        </details>
      )}

      {directorio.cerradas.length > 0 && (
        <details className="directorio-detalle">
          <summary>Tiendas cerradas según el directorio ({directorio.cerradas.length})</summary>
          <ul>
            {directorio.cerradas.map((c) => (
              <li key={c.ceco}>
                {c.nombre} · {c.ceco}
              </li>
            ))}
          </ul>
        </details>
      )}

      {plan.ausentes.length > 0 && (
        <details className="directorio-detalle">
          <summary>En el catálogo pero no en el directorio ({plan.ausentes.length})</summary>
          <ul>
            {plan.ausentes.map((t) => (
              <li key={t.id}>
                {t.nombre}
                {t.ceco ? ` · ${t.ceco}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}

      {directorio.advertencias.length > 0 && (
        <details className="directorio-detalle" open>
          <summary>Avisos al leer el archivo ({directorio.advertencias.length})</summary>
          <ul>
            {directorio.advertencias.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </details>
      )}

      <p className="directorio-nota">
        Las tiendas cerradas o que ya no aparecen no se eliminan del catálogo, y si una celda del directorio
        viene vacía no se borra el dato que ya tenías.
      </p>

      <div className="directorio-acciones">
        <button className="btn-primary" onClick={() => onAplicar(plan)} disabled={!hayCambios}>
          {hayCambios ? `Aplicar cambios (${plan.nuevas.length + plan.cambios.length})` : 'No hay nada que actualizar'}
        </button>
        <button className="btn-secondary" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  )
}
