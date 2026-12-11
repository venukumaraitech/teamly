import { useEffect, useRef } from 'react'

// Floating 3D versions of the logo's shapes (circle, pill, square) behind the hero.
// three.js is loaded lazily so it never blocks the first paint.
const SHAPES = [
  // kind, x (-1..1 of half width), y (-1..1 of half height), z, scale, colour
  ['ball', -0.78, 0.42, -1, 1.15, 'coral'],
  ['box', -0.9, -0.35, -3, 1.1, 'violet'],
  ['pill', -0.52, -0.62, 0.5, 0.75, 'green'],
  ['ring', -0.6, 0.86, -4, 0.8, 'lilac'],
  ['pill', 0.8, 0.5, -1.5, 1.0, 'green'],
  ['ball', 0.58, -0.5, 0.8, 0.62, 'violet'],
  ['box', 0.95, -0.2, -3.5, 0.95, 'coral'],
  ['ball', 0.42, 0.9, -5, 0.55, 'lilac'],
  ['box', -0.32, 0.95, -6, 0.5, 'green'],
  ['ball', 0.12, -0.95, -6, 0.45, 'coral'],
]

const COLORS = { coral: '#ff8a65', green: '#3ddc84', violet: '#7c6cf6', lilac: '#beb4ff' }

export default function Hero3D() {
  const host = useRef(null)

  useEffect(() => {
    let disposed = false
    let cleanup = () => {}

    ;(async () => {
      const THREE = await import('three')
      const { RoundedBoxGeometry } = await import('three/examples/jsm/geometries/RoundedBoxGeometry.js')
      const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js')
      if (disposed || !host.current) return
      const el = host.current
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      renderer.toneMapping = THREE.NeutralToneMapping
      renderer.toneMappingExposure = 1.0
      renderer.outputColorSpace = THREE.SRGBColorSpace
      el.appendChild(renderer.domElement)

      const scene = new THREE.Scene()
      const pmrem = new THREE.PMREMGenerator(renderer)
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
      scene.environmentIntensity = 0.45

      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
      camera.position.set(0, 0, 16)

      const key = new THREE.DirectionalLight('#ffffff', 1.6)
      key.position.set(-4, 6, 8)
      scene.add(key, new THREE.AmbientLight('#ffffff', 0.15))

      const geos = {
        ball: new THREE.SphereGeometry(0.8, 64, 64),
        pill: new THREE.CapsuleGeometry(0.42, 1.05, 12, 32),
        box: new RoundedBoxGeometry(1.25, 1.25, 1.25, 6, 0.28),
        ring: new THREE.TorusGeometry(0.62, 0.24, 32, 96),
      }
      const mats = Object.fromEntries(
        Object.entries(COLORS).map(([k, c]) => [
          k,
          new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
        ])
      )

      const group = new THREE.Group()
      scene.add(group)
      const items = SHAPES.map(([kind, nx, ny, z, s, col], i) => {
        const m = new THREE.Mesh(geos[kind], mats[col])
        m.scale.setScalar(s)
        m.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, kind === 'pill' ? 0.6 : 0)
        group.add(m)
        return { m, nx, ny, z, s, phase: i * 1.7, spin: 0.08 + (i % 4) * 0.035 }
      })

      let halfW = 1
      let halfH = 1
      const place = () => {
        for (const it of items) {
          // spread across the visible frustum at the shape's own depth
          const d = camera.position.z - it.z
          const h = Math.tan((camera.fov * Math.PI) / 360) * d
          const narrow = camera.aspect < 1.1
          // smaller shapes hugging the edges on phones, so the copy stays readable
          const k = Math.min(1, Math.max(0.42, camera.aspect / 1.7))
          it.m.scale.setScalar(it.s * k)
          it.bx = it.nx * h * camera.aspect * (narrow ? 1.12 : 0.92)
          it.by = it.ny * h * 0.88
          it.m.position.set(it.bx, it.by, it.z)
        }
      }
      const resize = () => {
        const w = el.clientWidth
        const h = el.clientHeight
        renderer.setSize(w, h, false)
        camera.aspect = w / Math.max(h, 1)
        camera.updateProjectionMatrix()
        halfW = w / 2
        halfH = h / 2
        place()
      }
      resize()
      const ro = new ResizeObserver(resize)
      ro.observe(el)

      // gentle parallax towards the pointer
      const target = { x: 0, y: 0 }
      const onMove = (e) => {
        target.x = (e.clientX - halfW) / halfW
        target.y = (e.clientY - halfH) / halfH
      }
      window.addEventListener('pointermove', onMove, { passive: true })

      let visible = true
      const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
      io.observe(el)

      const clock = new THREE.Clock()
      let raf = 0
      const frame = () => {
        raf = requestAnimationFrame(frame)
        if (!visible) return
        const t = clock.getElapsedTime()
        for (const it of items) {
          it.m.position.y = it.by + Math.sin(t * 0.6 + it.phase) * 0.22
          it.m.position.x = it.bx + Math.cos(t * 0.45 + it.phase) * 0.12
          it.m.rotation.x += it.spin * 0.012
          it.m.rotation.y += it.spin * 0.016
        }
        group.rotation.y += (target.x * 0.08 - group.rotation.y) * 0.04
        group.rotation.x += (target.y * 0.05 - group.rotation.x) * 0.04
        renderer.render(scene, camera)
      }
      if (reduce) renderer.render(scene, camera)
      else frame()
      requestAnimationFrame(() => el.classList.add('on'))

      cleanup = () => {
        cancelAnimationFrame(raf)
        ro.disconnect()
        io.disconnect()
        window.removeEventListener('pointermove', onMove)
        Object.values(geos).forEach((g) => g.dispose())
        Object.values(mats).forEach((m) => m.dispose())
        pmrem.dispose()
        renderer.dispose()
        renderer.domElement.remove()
      }
    })().catch(() => {}) // no WebGL: the hero simply stays flat

    return () => {
      disposed = true
      cleanup()
    }
  }, [])

  return <div className="hero-3d" ref={host} aria-hidden />
}
