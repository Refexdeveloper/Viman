import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Shell from './Shell'
import DashboardPage from './pages/DashboardPage'
import CreatePrPage from './pages/CreatePrPage'
import TrackPrPage from './pages/TrackPrPage'
import RfqEntryPage from './pages/RfqEntryPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/requester/dashboard" replace />} />
        <Route element={<Shell />}>
          <Route path="/requester/dashboard" element={<DashboardPage />} />
          <Route path="/requester/create-pr" element={<CreatePrPage />} />
          <Route path="/requester/track-pr" element={<TrackPrPage />} />
          <Route path="/requester/rfq-entry" element={<RfqEntryPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/requester/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
