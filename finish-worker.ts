import { film } from './film.ts'
import { gameSheet } from './game-sheet.ts'

// Creating the frames is CPU-bound. Keep it off the board and UI threads.
// Closing the transfer window terminates the job before a file is saved.
self.onmessage = ({ data }) => {
  const url = new URL(data.url)
  const file = data.gif
    ? new Blob([film(url.hash)], { type: 'image/gif' })
    : new Blob([gameSheet(url.href)], { type: 'text/html' })
  self.postMessage(file)
}
