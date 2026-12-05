import React from 'react';

interface MobileShellProps {
  children: React.ReactNode;
  bottomDock?: React.ReactNode;
}

export function MobileShell({ children, bottomDock }: MobileShellProps) {
  return (
    <div className="min-h-screen w-full bg-[#000000] flex justify-center">
      <div className="flex flex-col h-[100dvh] w-full max-w-[430px] bg-[#000000] text-white relative overflow-hidden sm:border-x sm:border-white/5">
        <div className="flex-1 flex flex-col overflow-hidden safe-pt">
          {children}
        </div>
        {bottomDock}
      </div>
    </div>
  );
}
