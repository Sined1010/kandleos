/** Left edge of a hint under its button: under the button's left edge, pushed back so it stays `margin` px inside the window. */
export const tipLeft = (anchorLeft: number, tipWidth: number, viewportWidth: number, margin = 8): number =>
  Math.max(margin, Math.min(anchorLeft, viewportWidth - tipWidth - margin))

/** Top of a hint under its element, `gap` px below; above the element when there is no room below (bars at the bottom). */
export const tipUnder = (elTop: number, elBottom: number, tipHeight: number, viewportHeight: number, gap = 6, margin = 8): number =>
  elBottom + gap + tipHeight <= viewportHeight - margin ? elBottom + gap : Math.max(margin, elTop - gap - tipHeight)

/** Left edge of a hint beside a pane: `gap` px left of it; right of it when the left has no room; else at the margin. */
export const tipBeside = (paneLeft: number, paneRight: number, tipWidth: number, viewportWidth: number, gap = 6, margin = 8): number => {
  if (paneLeft - gap - tipWidth >= margin) return paneLeft - gap - tipWidth
  if (paneRight + gap + tipWidth <= viewportWidth - margin) return paneRight + gap
  return margin
}

/** Top of a hint beside an element: level with it, pushed back so it stays `margin` px inside the window. */
export const tipTop = (anchorTop: number, tipHeight: number, viewportHeight: number, margin = 8): number =>
  Math.max(margin, Math.min(anchorTop, viewportHeight - tipHeight - margin))
