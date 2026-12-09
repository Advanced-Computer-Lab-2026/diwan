import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import App from './app.jsx';
import { AuthProvider } from './context/auth-context.jsx';
import './styles/tokens.css';
import './styles/app.css';
import './styles/theme.css';
import './styles/palettes.css';
import './styles/responsive.css';

const router = createBrowserRouter([{ path: '*', element: <AuthProvider><App /></AuthProvider> }]);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
