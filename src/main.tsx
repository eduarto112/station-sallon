import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBook } from './book/book'
import { browserNotifier } from './notify/notifier'
import App from './ui/App'
import './index.css'

const book = createBook()
const now = () => new Date()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App book={book} notifier={browserNotifier} now={now} />
  </StrictMode>,
)
