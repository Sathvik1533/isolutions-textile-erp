import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';

import RootLayout from '../app/_layout';
import { PrivacyMask } from '../src/components/PrivacyMask';
import { ThemeProvider } from '../src/theme/ThemeContext';

describe('PrivacyMask (AppState background/inactive cover)', () => {
  let changeListeners: ((next: AppStateStatus) => void)[] = [];
  const mockRemove = jest.fn();
  let originalState: string | null | undefined;

  function emitAppState(next: AppStateStatus) {
    for (const listener of [...changeListeners]) {
      listener(next);
    }
  }

  beforeEach(() => {
    jest.clearAllMocks();
    changeListeners = [];
    originalState = AppState.currentState;
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: 'active',
    });
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      const fn = handler as (next: AppStateStatus) => void;
      changeListeners.push(fn);
      return {
        remove: () => {
          mockRemove();
          changeListeners = changeListeners.filter((item) => item !== fn);
        },
      } as never;
    });
  });

  afterEach(() => {
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: originalState,
    });
    jest.restoreAllMocks();
  });

  it('stays hidden when active and renders solid token cover on inactive and background', async () => {
    const rendered = await render(
      <ThemeProvider initialMode="light">
        <PrivacyMask />
      </ThemeProvider>,
    );

    expect(screen.queryByTestId('privacy-mask')).toBeNull();
    expect(changeListeners.length).toBeGreaterThanOrEqual(1);

    await act(async () => {
      emitAppState('inactive');
    });
    const maskInactive = screen.getByTestId('privacy-mask');
    expect(maskInactive).toBeTruthy();
    expect(maskInactive.props.accessibilityViewIsModal).toBe(true);
    expect(screen.getByText('iSolutions.aiii')).toBeTruthy();

    await act(async () => {
      emitAppState('background');
    });
    expect(screen.getByTestId('privacy-mask')).toBeTruthy();

    await act(async () => {
      emitAppState('active');
    });
    expect(screen.queryByTestId('privacy-mask')).toBeNull();

    await rendered.unmount();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  it('mounts inside RootLayout and activates when AppState becomes background', async () => {
    await render(<RootLayout />);

    expect(screen.queryByTestId('privacy-mask')).toBeNull();

    await act(async () => {
      emitAppState('background');
    });
    expect(screen.getByTestId('privacy-mask')).toBeTruthy();
  });
});
