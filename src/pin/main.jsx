import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/manuscript.css'
import './pin.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
