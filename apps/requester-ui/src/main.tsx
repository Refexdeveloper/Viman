import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/dashboard-fx.css'
import './styles/create-pr-fx.css'
import './index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
