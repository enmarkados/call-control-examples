import { useNavigate } from 'react-router-dom';
import { ConnectFormProps } from '../../types';
import { useQuery } from '@tanstack/react-query';
import { getStatusFunc } from '../../shared';

interface NavItemProps {
  appType: ConnectFormProps['appType'];
  label: string;
  description: string;
  children: React.ReactNode;
}

export default function NavItem({ appType, label, description, children }: NavItemProps) {
  const { data } = useQuery({
    queryFn: getStatusFunc(appType),
    queryKey: ['status', appType]
  });
  const navigate = useNavigate();
  const handleRowClick = () => {
    navigate(`/${appType}`);
  };
  function renderStatus(connected?: boolean) {
    return (
      <>
        {connected === true ? (
          <span className="relative flex items-center gap-2">
            <span className="neu-status active"></span>
            <span className="neu-badge" style={{ color: 'var(--neu-success)' }}>Connected</span>
          </span>
        ) : (
          <span className="relative flex items-center gap-2">
            <span className="neu-status inactive"></span>
            <span className="neu-badge" style={{ color: 'var(--neu-danger)' }}>Disconnected</span>
          </span>
        )}
      </>
    );
  }
  return (
    <tr
      className="neu-table-row cursor-pointer mb-2"
      onClick={() => handleRowClick()}
    >
      <td className="p-4 text-start min-w-[175px]">
        <div className="flex items-center gap-3">
          <div className="relative inline-block shrink-0 rounded-xl neu-card p-2">
            <div className="flex h-10 w-10 items-center justify-center">
              {children}
            </div>
          </div>
          <div className="flex flex-col justify-start">
            <span className="mb-0 font-medium text-sm transition-colors duration-200 ease-in-out" style={{ color: 'var(--neu-text)' }}>
              {label}
            </span>
          </div>
        </div>
      </td>
      <td className="p-4 text-start font-medium text-sm">{renderStatus(data?.connected)}</td>
      <td className="p-4 text-start font-normal text-sm" style={{ color: 'var(--neu-text-muted)' }}>{description}</td>
    </tr>
  );
}
