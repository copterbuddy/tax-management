import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import '../i18n/index';
import { AppErrorBoundary } from './ErrorBoundary';

function ThrowingChild({ state }: { state: { shouldThrow: boolean } }) {
  if (state.shouldThrow) throw new Error('Boom in render');
  return <div>Healthy child</div>;
}

describe('AppErrorBoundary', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders children when no error occurs', () => {
    render(
      <AppErrorBoundary>
        <ThrowingChild state={{ shouldThrow: false }} />
      </AppErrorBoundary>,
    );
    expect(screen.getByText('Healthy child')).toBeInTheDocument();
  });

  it('catches render errors and recovers on reset click', () => {
    const state = { shouldThrow: true };
    render(
      <AppErrorBoundary>
        <ThrowingChild state={state} />
      </AppErrorBoundary>,
    );
    expect(screen.getByText('Boom in render')).toBeInTheDocument();

    state.shouldThrow = false;
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('Healthy child')).toBeInTheDocument();
  });
});
