const icons = {
  "map": [
    "047857",
    "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16m6-14v16"
  ],
  "patrol": [
    "b45309",
    "M12 2c1 6-7 7-7 13a7 7 0 0 0 14 0c0-4-2-6-3-7l-2 4c1-5 0-8-2-10Z M9 19q-1-3 3-5 4 3 3 5"
  ],
  "center": [
    "4338ca",
    "M12 12l7-7M9 7a6 6 0 1 0 8 2M13 2.5A9.5 9.5 0 1 0 21 8M12 11a1 1 0 1 0 .1 0"
  ],
  "report": [
    "be123c",
    "M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v4m0 4v.2"
  ],
  "search": [
    "0369a1",
    "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5M7 10l2.5 2.5L14 8"
  ],
  "chart": [
    "6d28d9",
    "M3 3v18h18M8 16v-5m5 5V5m5 11V8"
  ],
  "daily": [
    "0e7490",
    "M6 4h12q2 0 2 2v13q0 2-2 2H6q-2 0-2-2V6q0-2 2-2ZM8 2v4m8-4v4M4 9h16m-12 4h8m-8 4h5"
  ],
  "download": [
    "0f766e",
    "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0M4 6v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0"
  ],
  "qr": [
    "334155",
    "M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM14 14h3v3h4m-7 4h2m5 0h.1M21 13v.1M12 12h.1"
  ],
  "staff": [
    "1e40af",
    "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a5 5 0 0 1 5-5l3 4 3-4a5 5 0 0 1 5 5v2Z"
  ],
  "weather": [
    "0369a1",
    "M7 16a4 4 0 1 1 0-8 6 6 0 0 1 11.5 1A3.5 3.5 0 0 1 18 16ZM9 19l-1 2m7-2-1 2"
  ],
  "layers": [
    "0f766e",
    "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"
  ],
  "install": [
    "4338ca",
    "M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4"
  ]
} as const

export default function ServiceIcon({name}:{name:keyof typeof icons}){
  const [color,path]=icons[name]
  return <svg aria-hidden="true" viewBox="0 0 32 32" style={{width:26,height:26,flexShrink:0}}>
    <rect width="32" height="32" rx="9" fill={'#'+color}/>
    <path transform="translate(4 4)" d={path} fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
}
