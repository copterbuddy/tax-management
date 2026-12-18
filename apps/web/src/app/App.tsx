import { AuthGate } from '@/features/auth';
import { AppShell as Dashboard } from './AppShell';

function App() {
  return (
    <AuthGate>
      <Dashboard />
    </AuthGate>
  );
}

export default App;
export { App };
