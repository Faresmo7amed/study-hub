import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import PrivacyPolicy from './PrivacyPolicy.jsx'

// The saved theme is applied before the first paint, so a dark choice never flashes light for a frame.
// Same storage key and same values as the theme store in shared.js: "system", "dark" or "light".
try {
    const saved = JSON.parse(localStorage.getItem('studyhub.v1.theme') || '"system"')
    if (saved === 'dark' || saved === 'light') document.documentElement.dataset.theme = saved
} catch { /* storage blocked or unreadable: the app falls back to the system theme */ }

// /privacy is a public page: it renders outside <App /> so it is not behind the login gate
const isPrivacy = window.location.pathname.replace(/\/+$/, '') === '/privacy'

createRoot(document.getElementById('root')).render(
    <StrictMode>
        {isPrivacy ? <PrivacyPolicy /> : <App />}
    </StrictMode>,
)
