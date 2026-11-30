import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import AuthProvider from './components/AuthProvider'
import { Footer, Nav, type View } from './components/Chrome'
import { useAuth } from './lib/auth'
import Company from './pages/Company'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Workspace from './pages/Workspace'

const viewFromHash = (): View => {
  const h = window.location.hash
  if (h.startsWith('#/workspace')) return 'workspace'
  if (h.startsWith('#/perusahaan')) return 'perusahaan'
  return 'landing'
}

function Routed({ view }: { view: View }) {
  const { me } = useAuth()
  if (view === 'landing') return <Landing />
  // Workspace dan halaman perusahaan butuh login.
  if (me === undefined) return <p className="px-6 py-16 text-center text-[14px] text-muted">Memeriksa sesi…</p>
  if (!me) return <Login />
  return view === 'perusahaan' ? <Company /> : <Workspace key={me.company.id} />
}

export default function App() {
  const [view, setView] = useState<View>(viewFromHash)
  useEffect(() => {
    const onHash = () => {
      const next = viewFromHash()
      setView((cur) => {
        if (cur !== next) window.scrollTo({ top: 0 })
        return next
      })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <div className="flex min-h-dvh flex-col">
          <Nav view={view} />
          <div className="flex-1">
            <Routed view={view} />
          </div>
          <Footer view={view} />
        </div>
      </AuthProvider>
    </MotionConfig>
  )
}
