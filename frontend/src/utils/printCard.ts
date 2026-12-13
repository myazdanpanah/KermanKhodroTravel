/**
 * Prints the contents of a modal/card element in an isolated RTL print window
 * so browser print doesn't clip scrollable modal containers or print the background page.
 */
import { PRINT_INK } from '../lib/themeTokens'

export function printCardElement(el: HTMLElement | null, title = 'چاپ سند'): void {
  if (!el) {
    window.print()
    return
  }

  const win = window.open('', '_blank', 'width=1024,height=768')
  if (!win) {
    window.print()
    return
  }

  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((node) => node.outerHTML)
    .join('\n')

  win.document.open()
  win.document.write(`<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  ${styles}
  <style>
    @page { size: auto; margin: 12mm; }
    html, body {
      background: ${PRINT_INK.paper} !important;
      color: ${PRINT_INK.text} !important;
      height: auto !important;
      overflow: visible !important;
      font-family: 'B Nazanin', 'BNazanin', 'KKT Vazirmatn', Vazirmatn, Tahoma, sans-serif !important;
    }
    .overflow-y-auto, .overflow-auto, .overflow-x-auto {
      overflow: visible !important;
      max-height: none !important;
    }
    .print-hide, button[title="بستن"], button[title="بستن (Esc)"] {
      display: none !important;
    }
  </style>
</head>
<body>
  <div dir="rtl" class="p-2">${el.innerHTML}</div>
</body>
</html>`)
  win.document.close()
  win.focus()
  window.setTimeout(() => {
    win.print()
    win.close()
  }, 300)
}
