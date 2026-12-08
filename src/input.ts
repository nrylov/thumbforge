import { useEffect, useRef, useState } from 'react';
export function useController(actions: {
  back: () => void;
  tab: (direction: number) => void;
  update: () => void;
}) {
  const refs = useRef(actions);
  refs.current = actions;
  const [controller, setController] = useState('Keyboard & mouse');
  useEffect(() => {
    const scope = () =>
      document.querySelector('[role="dialog"]') ||
      document.querySelector('[data-nav-scope]') ||
      document.body;
    function candidates() {
      return [...scope().querySelectorAll<HTMLElement>('[data-nav]')].filter(
        (el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0,
      );
    }
    function focus(direction: string) {
      const list = candidates(),
        current = document.activeElement as HTMLElement;
      if (!list.includes(current)) {
        list[0]?.focus();
        return;
      }
      const a = current.getBoundingClientRect(),
        ax = a.x + a.width / 2,
        ay = a.y + a.height / 2;
      const options = list
        .filter((el) => el !== current)
        .map((el) => {
          const b = el.getBoundingClientRect();
          const dx = b.x + b.width / 2 - ax,
            dy = b.y + b.height / 2 - ay;
          const forward =
            direction === 'right'
              ? dx
              : direction === 'left'
                ? -dx
                : direction === 'down'
                  ? dy
                  : -dy;
          const across =
            direction === 'right' || direction === 'left' ? Math.abs(dy) : Math.abs(dx);
          return { el, forward, score: forward + across * 3 };
        })
        .filter((x) => x.forward > 2)
        .sort((a, b) => a.score - b.score);
      options[0]?.el.focus();
      options[0]?.el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        refs.current.back();
        return;
      }
      if (e.key === 'Tab' && document.querySelector('[role="dialog"]')) {
        const list = candidates(),
          index = list.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        list[(index + (e.shiftKey ? -1 : 1) + list.length) % list.length]?.focus();
        return;
      }
      if ((e.target as HTMLElement).matches('input,textarea')) return;
      const d: Record<string, string> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      };
      if (d[e.key]) {
        e.preventDefault();
        focus(d[e.key]);
      }
    }
    window.addEventListener('keydown', key);
    let frame = 0,
      last = 0,
      lastDirection = '',
      previous: boolean[] = [];
    let padName = '';
    const poll = (time: number) => {
      const pad = [...(navigator.getGamepads?.() || [])].find(Boolean);
      const name = pad ? pad.id : 'Keyboard & mouse';
      if (name !== padName) {
        padName = name;
        setController(name);
      }
      if (pad) {
        const pressed = pad.buttons.map((b) => b.pressed);
        const edge = (i: number) => pressed[i] && !previous[i];
        if (pad.mapping !== 'standard') {
          previous = pressed;
          frame = requestAnimationFrame(poll);
          return;
        }
        let dir = pressed[12]
          ? 'up'
          : pressed[13]
            ? 'down'
            : pressed[14]
              ? 'left'
              : pressed[15]
                ? 'right'
                : (pad.axes[1] || 0) < -0.55
                  ? 'up'
                  : (pad.axes[1] || 0) > 0.55
                    ? 'down'
                    : (pad.axes[0] || 0) < -0.55
                      ? 'left'
                      : (pad.axes[0] || 0) > 0.55
                        ? 'right'
                        : '';
        if (dir && (dir !== lastDirection || time - last > 190)) {
          focus(dir);
          last = time;
        }
        lastDirection = dir;
        if (edge(0)) {
          if (!candidates().includes(document.activeElement as HTMLElement))
            candidates()[0]?.focus();
          else (document.activeElement as HTMLElement)?.click();
        }
        if (edge(1)) refs.current.back();
        if (edge(4)) refs.current.tab(-1);
        if (edge(5)) refs.current.tab(1);
        if (edge(3)) refs.current.update();
        previous = pressed;
      } else previous = [];
      frame = requestAnimationFrame(poll);
    };
    frame = requestAnimationFrame(poll);
    return () => {
      window.removeEventListener('keydown', key);
      cancelAnimationFrame(frame);
    };
  }, []);
  return controller;
}
