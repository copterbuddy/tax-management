import { act, renderHook } from '@testing-library/react';
import { useDensity } from './useDensity';

describe('useDensity', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-density');
  });

  it('defaults to comfortable and persists toggled compact density', () => {
    const { result } = renderHook(() => useDensity());
    expect(result.current[0]).toBe('comfortable');
    expect(document.documentElement.getAttribute('data-density')).toBe('comfortable');

    act(() => {
      result.current[1]();
    });

    expect(result.current[0]).toBe('compact');
    expect(document.documentElement.getAttribute('data-density')).toBe('compact');
    expect(localStorage.getItem('tax_tracker_density')).toBe('compact');
  });

  it('restores saved density from localStorage', () => {
    localStorage.setItem('tax_tracker_density', 'compact');
    const { result } = renderHook(() => useDensity());
    expect(result.current[0]).toBe('compact');
  });
});
