/** Two bars and a lens: an H whose crossbar is the lens. */
export const Logo = () => (
  <svg className="logo" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M1 2h4.5v20H1zM18.500 2H23v20h-4.500z" fill="currentColor" />
    <circle cx="12" cy="12" r="5.200" fill="none" stroke="currentColor" strokeWidth="3" />
  </svg>
)

const SOLID = {
  photo: 'M3 7h4l2-3h6l2 3h4v13H3zM12 9.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  video: 'M2 6h13v12H2zM16.500 10.500 22 7v10l-5.500-3.500z',
  play: 'M6 4l14 8-14 8z', pause: 'M6 4h4.500v16H6zM13.500 4H18v16h-4.500z',
  gallery: 'M2 4h20v16H2zM4.500 6.500v11h15v-11zM6 16l4-5.500 3 3.700 2-2.200 3 4zM15.500 7.800a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400z',
  flash: 'M13 2 5 13.500h5.500L9 22l9-12.500h-6z',
  slow: 'M17 2 9 13.500h5.500L13 22l9-12.500h-6zM2 5.500h8.500v2.200H2zM1 11h6v2.200H1zM3 16.500h7v2.200H3z',
  timer: 'M9 1h6v2.500H9zM12 5a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM10.800 8.500h2.400v6h-2.400z',
  index: 'M3 3h5v5H3zM9.500 3h5v5h-5zM16 3h5v5h-5zM3 9.500h5v5H3zM9.500 9.500h5v5h-5zM16 9.500h5v5h-5zM3 16h5v5H3zM9.500 16h5v5h-5zM16 16h5v5h-5z',
  quality: 'M12 2.500l2.900 6.300 6.800.8-5 4.700 1.300 6.800-6-3.400-6 3.400 1.300-6.800-5-4.700 6.800-.8z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1.500h2v3.500h-2zM11 19h2v3.500h-2zM1.500 11H5v2H1.500zM19 11h3.500v2H19zM4 5.400 5.400 4l2.500 2.500-1.400 1.400zM16.100 17.500l1.400-1.400L20 18.600 18.600 20zM4 18.600l2.500-2.500 1.400 1.400L5.400 20zM16.100 6.500 18.600 4 20 5.400l-2.500 2.500z',
  left: 'M15 5v14l-8-7z', right: 'M9 5v14l8-7z', up: 'M5 15h14l-7-8z', down: 'M5 9h14l-7 8z',
}
const LINES = {
  check: 'M4 12.500l5.500 5.500L20 6.500', cross: 'M5 5l14 14M19 5L5 19', add: 'M12 4v16M4 12h16',
  menu: 'M4 6h16M4 12h16M4 18h16', grid: 'M3.500 3.500h17v17h-17zM9.200 3.500v17M14.800 3.500v17M3.500 9.200h17M3.500 14.800h17',
  date: 'M3.500 5.500h17v15h-17zM3.500 10h17M8 2.500v5M16 2.500v5', lens: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z',
  flip: 'M4 10a8.300 8.300 0 0 1 15-2.500M20 14a8.300 8.300 0 0 1-15 2.500M19.500 3v5h-5M4.500 21v-5h5', looks: 'M9 4.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11zM15 8.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11z',
  ratio: 'M2.500 6h19v12h-19zM7 6v12M17 6v12', edit: 'M4 7h9M17 7h3M15 4.500v5M4 17h3M11 17h9M9 14.500v5',
  share: 'M12 15V3.500M7 8l5-4.500L17 8M5 12.500v8h14v-8', bin: 'M4 6.500h16M9 6V3.500h6V6M6 6.500l1 14h10l1-14M10 10.500v6M14 10.500v6',
  frame: 'M2.500 4h19v16h-19zM6 11V7.500h3.500M18 11V7.500h-3.500M6 13v3.500h3.500M18 13v3.500h-3.500',
  single: 'M4 4h16v16H4z', double: 'M3 3h12.500v12.500H3zM8.500 8.500H21V21H8.500z', strip: 'M7 2h10v20H7zM7 7h10M7 12h10M7 17h10', paste: 'M8 4.500H5v16h14v-16h-3M8.500 2.800h7v4h-7z', send: 'M3.500 11.500 20.500 4l-6 16.500-3.500-6.500zM11 14l9.500-10',
  undo: 'M8.500 4.500L4 9l4.500 4.500M4.500 9H14a5.500 5.500 0 0 1 0 11H8', select: 'M3.500 3.500h17v17h-17zM7.500 12l3.300 3.300L16.800 9',
}
export type IconName = keyof typeof SOLID | keyof typeof LINES
export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    {name in SOLID
      ? <path d={SOLID[name as keyof typeof SOLID]} fill="currentColor" fillRule="evenodd" />
      : <path d={LINES[name as keyof typeof LINES]} fill="none" stroke="currentColor" strokeWidth="2.200" />}
  </svg>
)
