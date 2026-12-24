// Six wedges that meet in the middle. Moving each one outward along its own angle opens a hexagon.
const BLADE = 'M0 0L110 190.500L-110 190.500z'
const SHADES = ['#3a3d40', '#2c2e31', '#232527', '#1c1e20', '#26282b', '#33363a']

/** The lens shutter over the viewfinder. */
export const Iris = ({ open }: { open: boolean }) => (
  <svg className="iris" data-open={open} viewBox="-66.700 -50 133.400 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <g className="twist">
      {SHADES.map((shade, i) => (
        <g key={i} transform={`rotate(${i * 60})`}><path className="blade" d={BLADE} fill={shade} stroke="#6b7074" strokeWidth=".5" /></g>
      ))}
    </g>
  </svg>
)
