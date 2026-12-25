import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/manuscript.css'
import './play.css'
import App from './App.jsx'
import { keepOffline } from '../offline.js'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)

keepOffline()
