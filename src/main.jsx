import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Without <StrictMode>: in development it builds every scene twice, and the page stutters on it
createRoot(document.getElementById('root')).render(<App />)
