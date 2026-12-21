import { useEffect, useState } from 'react'
import { getDemoInfo } from '../../api/demo'

/**
 * Live-demo copyright watermark: "© RenderedBy · Live demo" tiled diagonally across every screen
 * in the RenderedBy brand colours (blue #1E6BC4, teal #00B3BD), slowly drifting.
 * Shown only when the server runs in DEMO_MODE. Clicks pass straight through it.
 */

const BLUE = '#1E6BC4'
const TEAL = '#00B3BD'
const YEAR = new Date().getFullYear()

// One tile, horizontal text; the whole layer is rotated, so no copy is ever cut at a tile edge.
// Two staggered copies per tile give a brick pattern.
const tile = `
<svg xmlns="http://www.w3.org/2000/svg" width="580" height="200" viewBox="0 0 580 200">
  <g font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-weight="700">
    <text x="20" y="60" font-size="26"><tspan fill="${BLUE}">© ${YEAR} Rendered</tspan><tspan fill="${TEAL}">By</tspan></text>
    <text x="22" y="84" font-size="12" letter-spacing="4" fill="${TEAL}">LIVE DEMO</text>
    <text x="310" y="160" font-size="26"><tspan fill="${BLUE}">© ${YEAR} Rendered</tspan><tspan fill="${TEAL}">By</tspan></text>
    <text x="312" y="184" font-size="12" letter-spacing="4" fill="${TEAL}">LIVE DEMO</text>
  </g>
</svg>`
const TILE_URL = `url("data:image/svg+xml;utf8,${encodeURIComponent(tile.trim())}")`

export default function DemoWatermark() {
  const [on, setOn] = useState(false)
  useEffect(() => { getDemoInfo().then((d) => setOn(d.demo)) }, [])
  if (!on) return null

  return (
    <>
      <div className="rb-demo-watermark" aria-hidden="true"><div className="rb-demo-watermark__layer" /></div>
      <style>{`
        .rb-demo-watermark {
          position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; overflow: hidden;
          opacity: 0.10;
          animation: rbWatermarkPulse 6s ease-in-out infinite;
        }
        .rb-demo-watermark__layer {
          position: absolute; left: 50%; top: 50%; width: 220vmax; height: 220vmax;
          margin: -110vmax 0 0 -110vmax; transform: rotate(-24deg);
          background-image: ${TILE_URL};
          background-size: 580px 200px;
          animation: rbWatermarkDrift 40s linear infinite;
          will-change: background-position;
        }
        @keyframes rbWatermarkDrift {
          from { background-position: 0 0; }
          to   { background-position: 580px 200px; }
        }
        @keyframes rbWatermarkPulse {
          0%, 100% { opacity: 0.08; }
          50%      { opacity: 0.14; }
        }
        @media print {
          .rb-demo-watermark { opacity: 0.18; animation: none; }
          .rb-demo-watermark__layer { animation: none; }
        }
        @media (prefers-reduced-motion: reduce) {
          .rb-demo-watermark, .rb-demo-watermark__layer { animation: none; }
        }
      `}</style>
    </>
  )
}
