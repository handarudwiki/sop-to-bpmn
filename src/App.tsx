import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import { embedded, Footer, Nav } from './components/Chrome'
import { AkProvider } from './lib/ak'
import Landing from './pages/Landing'
import Intelligence from './pages/Intelligence'
import Portfolio from './pages/Portfolio'
import Workspace from './pages/Workspace'

type View = 'landing' | 'workspace' | 'portfolio' | 'intel'
const viewFromHash = (): View => {
  const h = window.location.hash
  return h.startsWith('#/workspace') ? 'workspace' : h.startsWith('#/portofolio') ? 'portfolio' : h.startsWith('#/intelijen') ? 'intel' : 'landing'
}

export default function App() {
  const [view, setView] = useState<View>(viewFromHash)
  const [key, setKey] = useState(0)

  useEffect(() => {
    const onHash = () => {
      const next = viewFromHash()
      setView((cur) => {
        if (cur !== next) window.scrollTo({ top: 0 })
        return next
      })
      setKey((k) => k + 1)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <AkProvider>
        <div className="flex min-h-dvh flex-col">
          <Nav view={view === 'landing' && !embedded ? 'landing' : 'workspace'} />
          <div className="flex-1">
            {view === 'landing' && !embedded ? <Landing /> : view === 'landing' ? <Portfolio /> : view === 'portfolio' ? <Portfolio /> : view === 'intel' ? <Intelligence /> : <Workspace key={key} />}
          </div>
          {!embedded && <Footer view={view === 'landing' ? 'landing' : 'workspace'} />}
        </div>
      </AkProvider>
    </MotionConfig>
  )
}
