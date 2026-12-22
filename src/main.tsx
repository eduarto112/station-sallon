import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBook } from './book/book'
import { browserNotifier } from './notify/notifier'
import App from './ui/App'
import './index.css'

// Asks the browser not to delete the data when the phone runs low on storage.
// Safari grants it to an installed home-screen app; a refusal changes nothing else.
navigator.storage
  ?.persist?.()
  .catch((error: unknown) => console.warn(error))

const book = createBook()
const now = () => new Date()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App book={book} notifier={browserNotifier} now={now} />
  </StrictMode>,
)
