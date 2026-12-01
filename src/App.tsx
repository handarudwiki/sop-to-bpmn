import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import AppShell from './components/AppShell'
import { embedded } from './components/Chrome'
import { AkProvider } from './lib/ak'
import Compliance from './pages/Compliance'
import Dashboard from './pages/Dashboard'
import Intelligence from './pages/Intelligence'
import Landing from './pages/Landing'
import Login from './pages/Login'
import SopLibrary from './pages/SopLibrary'
import Workspace from './pages/Workspace'

type View = 'landing' | 'login' | 'dashboard' | 'sop' | 'workspace' | 'intel' | 'kepatuhan'

const viewFromHash = (): View => {
  const h = window.location.hash
  if (h.startsWith('#/masuk')) return 'login'
  if (h.startsWith('#/dashboard')) return 'dashboard'
  if (h.startsWith('#/sop') || h.startsWith('#/portofolio')) return 'sop'
  if (h.startsWith('#/workspace')) return 'workspace'
  if (h.startsWith('#/intelijen')) return 'intel'
  if (h.startsWith('#/kepatuhan')) return 'kepatuhan'
  return embedded ? 'dashboard' : 'landing'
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
        {view === 'landing' ? (
          <Landing />
        ) : view === 'login' ? (
          <Login />
        ) : view === 'dashboard' ? (
          <Dashboard />
        ) : view === 'sop' ? (
          <SopLibrary />
        ) : view === 'intel' ? (
          <Intelligence key={key} />
        ) : view === 'kepatuhan' ? (
          <Compliance />
        ) : (
          <AppShell active="sop">
            <Workspace key={key} />
          </AppShell>
        )}
      </AkProvider>
    </MotionConfig>
  )
}
