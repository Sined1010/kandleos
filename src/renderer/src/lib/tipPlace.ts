/** Left edge of a hint under its button: under the button's left edge, pushed back so it stays `margin` px inside the window. */
export const tipLeft = (anchorLeft: number, tipWidth: number, viewportWidth: number, margin = 8): number =>
  Math.max(margin, Math.min(anchorLeft, viewportWidth - tipWidth - margin))
