/** Hacia dónde mira un string y dónde está el sol, vistos desde arriba: si el sol cae en su abanico, le da. */
export function Rosa({ azimut, sol, luz, tamano = 48 }: { azimut: number; sol: { azimut: number; elevacion: number }; /** 0 a 1: cuánto le da. */ luz: number; tamano?: number }) {
  const G = Math.PI / 180, R = 21, en = (az: number, r: number) => [24 + r * Math.sin(az * G), 24 - r * Math.cos(az * G)] as const
  const [x1, y1] = en(azimut - 52, R), [x2, y2] = en(azimut + 52, R), dia = sol.elevacion > 0
  const [sx, sy] = en(sol.azimut, dia ? ((90 - Math.min(90, sol.elevacion)) / 90) * (R - 1.5) : R), [nx, ny] = en(0, R + 0.5)
  return (
    <svg className="rosa" viewBox="0 0 48 48" width={`${tamano / 16}rem`} height={`${tamano / 16}rem`} aria-hidden>
      <circle cx={24} cy={24} r={R} fill="var(--hundido)" />
      <path d={`M24 24L${x1.toFixed(2)} ${y1.toFixed(2)}A${R} ${R} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}Z`} fill="var(--luz)" opacity={0.14 + 0.62 * luz} />
      <circle cx={nx} cy={ny} r={1.5} fill="var(--tinta2)" />
      <circle cx={sx} cy={sy} r={dia ? 3.6 : 2.6} fill={dia ? 'var(--tinta)' : 'none'} stroke={dia ? 'none' : 'var(--tinta2)'} strokeWidth={1.2} />
    </svg>
  )
}
