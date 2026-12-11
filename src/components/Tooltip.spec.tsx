import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Tooltip } from './Tooltip';

function setTriggerRect(left: number, right: number, innerWidth: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: innerWidth,
  });
  return jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: left,
    y: 40,
    left,
    right,
    top: 40,
    bottom: 58,
    width: right - left,
    height: 18,
    toJSON: () => ({}),
  } as DOMRect);
}

describe('Tooltip viewport clamping & dismissal', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('toggles open/closed on click and dismisses on Escape and outside mousedown', () => {
    setTriggerRect(600, 618, 1280);
    const { container } = render(
      <div>
        <span data-testid="outside">outside</span>
        <Tooltip content="Line 1\nLine 2" />
      </div>,
    );

    const trigger = screen.getByRole('button', { name: 'More information' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('[role="tooltip"]')).toBeNull();

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('[role="tooltip"]')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector('[role="tooltip"]')).toBeNull();

    fireEvent.click(trigger);
    expect(container.querySelector('[role="tooltip"]')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByTestId('outside'));
    expect(container.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('aligns popover to start near the left viewport edge', () => {
    setTriggerRect(8, 24, 390);
    const { container } = render(<Tooltip content="Edge test" />);

    fireEvent.click(screen.getByRole('button', { name: 'More information' }));
    const popover = container.querySelector('.tooltip-popover')!;
    expect(popover).toHaveClass('tooltip-align-start');
  });

  it('aligns popover to end near the right viewport edge', () => {
    setTriggerRect(350, 370, 390);
    const { container } = render(<Tooltip content="Edge test" />);

    fireEvent.click(screen.getByRole('button', { name: 'More information' }));
    const popover = container.querySelector('.tooltip-popover')!;
    expect(popover).toHaveClass('tooltip-align-end');
  });

  it('aligns popover to center when well inside viewport bounds', () => {
    setTriggerRect(600, 620, 1280);
    const { container } = render(<Tooltip content="Center test" />);

    fireEvent.click(screen.getByRole('button', { name: 'More information' }));
    const popover = container.querySelector('.tooltip-popover')!;
    expect(popover).toHaveClass('tooltip-align-center');
  });
});
