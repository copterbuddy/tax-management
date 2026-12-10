import { AuthGate } from './components/AuthGate';
import { Dashboard } from './components/Dashboard';
import './App.css';

function App() {
  return (
    <AuthGate>
      <Dashboard />
    </AuthGate>
  );
}

export default App;