import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import './motion-preference.css'
import './art-preference.css'
import {initArtStyle} from './lib/art-preference.jsx'
import {initMotionPreference} from './lib/motion-preference.jsx'

initMotionPreference()
initArtStyle()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

