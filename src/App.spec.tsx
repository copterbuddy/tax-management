import '@testing-library/jest-dom';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { render, screen } from '@testing-library/react';
import './i18n/index';
import authReducer from './store/authSlice';
import tradeReducer from './store/tradeSlice';
import dividendReducer from './store/dividendSlice';
import filingReducer from './store/filingSlice';
import syncReducer from './store/syncSlice';
import { ThemeProvider } from './context/ThemeContext';
import App from './App';

function createTestStore() {
  return configureStore({
    reducer: {
      auth: authReducer,
      trade: tradeReducer,
      dividend: dividendReducer,
      filing: filingReducer,
      sync: syncReducer,
    },
  });
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders the application shell inside AuthGate and ThemeProvider', () => {
    const store = createTestStore();
    render(
      <Provider store={store}>
        <ThemeProvider>
          <App />
        </ThemeProvider>
      </Provider>,
    );
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });
});
