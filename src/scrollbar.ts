// A scroll bar drawn by the app. The 2018 Model 3 leaves the browser's own bar blank.

const MIN_THUMB_PX = 60; // large enough for a finger

/** Ties the bar to the scrolling element. Returns a function to call when its content or size changes. */
export function attachScrollbar(body: HTMLElement, bar: HTMLElement, thumb: HTMLElement): () => void {
  let grab = 0; // where on the thumb it is held
  let dragging = false;

  const thumbHeight = () => Math.max(MIN_THUMB_PX, (bar.clientHeight * body.clientHeight) / body.scrollHeight);
  const update = () => {
    const hidden = body.scrollHeight - body.clientHeight;
    const height = thumbHeight();
    thumb.style.visibility = hidden > 1 ? 'inherit' : 'hidden';
    thumb.style.height = height + 'px';
    const part = hidden > 0 ? Math.min(1, Math.max(0, body.scrollTop / hidden)) : 0;
    thumb.style.top = part * (bar.clientHeight - height) + 'px';
  };
  const drag = (y: number) => {
    const room = bar.clientHeight - thumbHeight();
    if (room <= 0) return;
    const top = y - bar.getBoundingClientRect().top - grab;
    body.scrollTop = (top / room) * (body.scrollHeight - body.clientHeight);
    update();
  };
  const press = (y: number) => {
    const box = thumb.getBoundingClientRect();
    // Pressing beside the thumb brings its middle to the finger.
    grab = y >= box.top && y <= box.bottom ? y - box.top : box.height / 2;
    drag(y);
  };

  body.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  bar.addEventListener('touchstart', (e) => {
    e.preventDefault(); // no simulated mouse events
    press(e.touches[0].clientY);
  });
  bar.addEventListener('touchmove', (e) => {
    e.preventDefault();
    drag(e.touches[0].clientY);
  });
  bar.addEventListener('mousedown', (e) => {
    e.preventDefault();
    dragging = true;
    press(e.clientY);
  });
  document.addEventListener('mousemove', (e) => {
    if (dragging) drag(e.clientY);
  });
  document.addEventListener('mouseup', () => {
    dragging = false;
  });
  return update;
}
