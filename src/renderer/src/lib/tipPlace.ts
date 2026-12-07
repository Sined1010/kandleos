/** Left edge of a hint under its button: under the button's left edge, pushed back so it stays `margin` px inside the window. */
export const tipLeft = (anchorLeft: number, tipWidth: number, viewportWidth: number, margin = 8): number =>
  Math.max(margin, Math.min(anchorLeft, viewportWidth - tipWidth - margin))

/** Left edge of a hint beside a pane: its right edge `gap` px left of the pane, kept `margin` px inside the window. */
export const tipLeftOf = (paneLeft: number, tipWidth: number, gap = 6, margin = 8): number =>
  Math.max(margin, paneLeft - gap - tipWidth)

/** Top of a hint beside an element: level with it, pushed back so it stays `margin` px inside the window. */
export const tipTop = (anchorTop: number, tipHeight: number, viewportHeight: number, margin = 8): number =>
  Math.max(margin, Math.min(anchorTop, viewportHeight - tipHeight - margin))
