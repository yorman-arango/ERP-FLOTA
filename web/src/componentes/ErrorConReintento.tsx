export function ErrorConReintento({ mensaje, alReintentar }: { mensaje: string; alReintentar: () => void }) {
  return (
    <div>
      <p className="error" role="alert">
        {mensaje}
      </p>
      <button className="secundario" onClick={alReintentar}>
        Reintentar
      </button>
    </div>
  )
}
