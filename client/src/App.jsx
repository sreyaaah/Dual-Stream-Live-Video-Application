import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Landing from './pages/Landing';
import ClientPage from './pages/ClientPage';
import HostDashboard from './pages/HostDashboard';

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/client" element={<ClientPage />} />
        <Route path="/host" element={<HostDashboard />} />
      </Routes>
    </Router>
  );
}

export default App;
