import { describe, expect, it } from 'vitest';
import { popupPosition, type PopupAnchor, type PopupViewport } from '@/lib/ui/popup';

const viewport = { left: 0, top: 0, width: 1024, height: 768 };
const anchor = { left: 100, right: 340, top: 100, bottom: 144, width: 240 };
function expectInside(control: PopupAnchor, screen: PopupViewport) {
  const position = popupPosition(control, screen);
  const top = 'top' in position ? position.top! : (screen.layoutHeight ?? screen.top + screen.height) - position.bottom! - position.maxHeight;
  expect(position.left).toBeGreaterThanOrEqual(screen.left);
  expect(position.left + position.width).toBeLessThanOrEqual(screen.left + screen.width);
  expect(top).toBeGreaterThanOrEqual(screen.top);
  expect(top + position.maxHeight).toBeLessThanOrEqual(screen.top + screen.height);
}
describe('dropdown placement', () => {
  it('aligns a select to its trigger and opens below when space permits', () => {
    expect(popupPosition(anchor, viewport)).toEqual({ left: 100, top: 150, width: 240, maxHeight: 300 });
  });
  it('opens above a trigger near the bottom', () => {
    const position = popupPosition({ ...anchor, top: 700, bottom: 744 }, viewport);
    expect(position).toEqual({ left: 100, bottom: 74, width: 240, maxHeight: 300 });
  });
  it('aligns action menus to the right edge', () => {
    expect(popupPosition({ left: 800, right: 840, top: 100, bottom: 140, width: 40 }, viewport, 300, 208, 'end').left).toBe(632);
  });
  it('keeps long menus within narrow screens and the mobile keyboard viewport', () => {
    for (const screen of [
      { left: 0, top: 0, width: 320, height: 480 },
      { left: 22, top: 100, width: 320, height: 260, layoutHeight: 800 },
      { left: 0, top: 0, width: 100, height: 80 },
    ]) expectInside({ left: 290, right: 690, top: 300, bottom: 344, width: 400 }, screen);
  });
  it('remains bounded when a scrolling parent moves the trigger outside the viewport', () => {
    expectInside({ ...anchor, top: -160, bottom: -116 }, viewport);
    expectInside({ ...anchor, top: 900, bottom: 944 }, viewport);
  });
});
