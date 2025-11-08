import { Link, Outlet } from 'react-router-dom';
import ReactQueryProvider from './react-query-provider';
import { ErrorBoundary } from './error-boundary';
import { VozenterLogo } from './components/VozenterLogo';
function App() {
  return (
    <main className="flex flex-wrap -mx-3 mb-5 h-screen">
      <div className="w-full h-full max-w-full px-3 mb-6 mx-auto">
        <div className="relative h-full flex-[1_auto] flex flex-col break-words min-w-0 rounded-[.95rem] m-5 neu-card">
          <div className="relative flex flex-col min-w-0 break-words rounded-2xl neu-inset">
            <div className="p-9 flex justify-between items-stretch flex-wrap min-h-[70px]">
              <h3 className="flex flex-col items-start justify-center m-2 ml-0 font-medium text-xl" style={{ color: 'var(--neu-text)' }}>
                <span className="mr-3 font-semibold text-lg">Call Control API</span>
                <span className="mt-1 font-normal text-base" style={{ color: 'var(--neu-text-muted)' }}>
                  Application samples
                </span>
                <Link className="text-base neu-button mt-3 py-1.5 px-4 text-sm" to="/" style={{ textDecoration: 'none' }}>
                  Home page
                </Link>
              </h3>
              <div id="error-portal" className="w-1/2 flex items-center justify-center"></div>
              <div>
                <a
                  className="flex flex-row items-center gap-2 text-[.925rem] font-medium leading-normal text-center align-middle cursor-pointer rounded-2xl transition-all duration-150 ease-in-out py-2 px-5 hover:scale-105"
                  href="https://vozenter.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ textDecoration: 'none' }}>
                  <span style={{ color: 'var(--neu-text-muted)', fontSize: '14px' }}>Powered by</span>
                  <VozenterLogo width={40} height={40} />
                </a>{' '}
              </div>
            </div>
            <ErrorBoundary>
              <ReactQueryProvider>
                <div className="flex-auto block py-8 pt-6 px-9" id="detail">
                  <Outlet></Outlet>
                </div>
              </ReactQueryProvider>
            </ErrorBoundary>
          </div>
        </div>
      </div>
    </main>
  );
}

export default App;
