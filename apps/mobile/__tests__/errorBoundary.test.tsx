import React, { useState } from 'react';
import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ScreenErrorBoundary } from '../src/components/ScreenErrorBoundary';
import { clientLogger } from '../src/diagnostics/clientLogger';
import { ThemeProvider } from '../src/theme/ThemeContext';

function Thrower({ shouldThrow }: { readonly shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error(
      'Render crash with Bearer eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiJ1MSJ9.sig and password=super-secret-value',
    );
  }
  return <Text testID="healthy-section">Loaded cleanly</Text>;
}

describe('ScreenErrorBoundary', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    clientLogger.clear();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    clientLogger.clear();
    consoleErrorSpy.mockRestore();
  });

  it('catches render errors, renders Reload section card without leaking secrets/stack, and resets on press', async () => {
    const onReset = jest.fn();

    function Wrapper() {
      const [shouldThrow, setShouldThrow] = useState(true);
      return (
        <ThemeProvider initialMode="light">
          <ScreenErrorBoundary
            screen="reports"
            sectionName="report grid"
            onReset={() => {
              onReset();
              setShouldThrow(false);
            }}
          >
            <Thrower shouldThrow={shouldThrow} />
          </ScreenErrorBoundary>
        </ThemeProvider>
      );
    }

    await render(<Wrapper />);

    expect(screen.getByTestId('screen-error-boundary')).toBeTruthy();
    expect(screen.getByText('Unable to display report grid')).toBeTruthy();
    expect(screen.getByText(/Support code: mob-/)).toBeTruthy();
    expect(screen.getByTestId('reload-section-button')).toBeTruthy();

    // Must never expose raw error messages, JWTs, passwords, or stack traces in UI
    expect(screen.queryByText(/super-secret-value/)).toBeNull();
    expect(screen.queryByText(/eyJhbGciOiJFZERTQSJ9/)).toBeNull();

    // Must emit redacted structured diagnostic log
    const events = clientLogger.getEvents();
    expect(events).toHaveLength(1);
    const logged = events[0];
    expect(logged.level).toBe('error');
    expect(logged.event).toBe('ui.render_error');
    expect(logged.code).toBe('UI_RENDER_ERROR');
    expect(logged.screen).toBe('reports');
    expect(logged.component).toBe('report grid');
    expect(logged.requestId).toMatch(/^mob-/);

    const serialized = JSON.stringify(logged);
    expect(serialized).not.toContain('super-secret-value');
    expect(serialized).not.toContain('eyJhbGciOiJFZERTQSJ9');
    expect(serialized).toContain('Bearer [REDACTED]');
    expect(serialized).toContain('password=[REDACTED]');

    await fireEvent.press(screen.getByTestId('reload-section-button'));

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('screen-error-boundary')).toBeNull();
    expect(screen.getByTestId('healthy-section')).toBeTruthy();
  });
});
