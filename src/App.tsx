import { AuthGate } from './components/AuthGate';
import { Dashboard } from './components/Dashboard';

function App() {
  return (
    <AuthGate>
      <Dashboard />
    </AuthGate>
  );
}

export default App;
