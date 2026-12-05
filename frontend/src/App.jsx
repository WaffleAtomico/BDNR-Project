import { Compass } from 'lucide-react'
import { Route, Routes } from 'react-router-dom'
import Header from './components/Header.jsx'
import { PinModalProvider } from './components/PinModal.jsx'
import { EmptyState } from './components/States.jsx'
import Home from './pages/Home.jsx'
import Explore from './pages/Explore.jsx'
import Discover from './pages/Discover.jsx'
import Boards from './pages/Boards.jsx'
import BoardDetail from './pages/BoardDetail.jsx'
import Profile from './pages/Profile.jsx'
import Upload from './pages/Upload.jsx'
import Admin from './pages/Admin.jsx'
import Analytics from './pages/Analytics.jsx'

export default function App() {
  return (
    <PinModalProvider>
      <Header />
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/discover" element={<Discover />} />
          <Route path="/boards" element={<Boards />} />
          <Route path="/boards/:boardId" element={<BoardDetail />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/upload" element={<Upload />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route
            path="*"
            element={
              <EmptyState
                title="Página no encontrada"
                icon={Compass}
                text="Revisa la dirección o vuelve al inicio."
              />
            }
          />
        </Routes>
      </main>
    </PinModalProvider>
  )
}
