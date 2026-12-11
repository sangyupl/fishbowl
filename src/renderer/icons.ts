// Inline SVG line icons (16 px, stroke 1.5, currentColor). 24x24 grid.
// chev, folder, plus, check and arrow are paths from Lucide (https://lucide.dev), ISC License, (c) Lucide Contributors;
// portions (c) Cole Bemis 2013-2022 as part of Feather (MIT). gear, interrupt, stop and stopParent are drawn for Fishbowl.
const NS = 'http://www.w3.org/2000/svg'
const PATHS = {
  chev: ['m9 18 6-6-6-6'],
  folder: ['M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'],
  plus: ['M5 12h14M12 5v14'],
  gear: ['M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1'],
  check: ['M20 6 9 17l-5-5'],
  arrow: ['M5 12h14M12 5l7 7-7 7'],
  interrupt: ['M9 5v14M15 5v14'],
  stop: ['M6 6h12v12H6z'],
  stopParent: ['M12 20V6M6 12l6-6 6 6']
} as const
export type IconName = keyof typeof PATHS

export function icon(name: IconName): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg')
  s.setAttribute('viewBox', '0 0 24 24')
  s.setAttribute('class', 'i')
  s.setAttribute('aria-hidden', 'true')
  for (const d of PATHS[name]) {
    const p = document.createElementNS(NS, 'path')
    p.setAttribute('d', d)
    s.append(p)
  }
  if (name === 'gear') {
    const c = document.createElementNS(NS, 'circle')
    c.setAttribute('cx', '12')
    c.setAttribute('cy', '12')
    c.setAttribute('r', '3')
    s.append(c)
  }
  return s
}
