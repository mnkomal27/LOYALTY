interface AnimatedBackdropProps {
  variant?: 'default' | 'wallet' | 'portal';
}

export function AnimatedBackdrop({ variant = 'default' }: AnimatedBackdropProps) {
  if (variant === 'wallet') {
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#060B13]">
        <div
          className="aurora-orb-a absolute -top-36 -left-32 h-[540px] w-[540px] rounded-full opacity-45"
          style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.55) 0%, rgba(16,185,129,0.12) 40%, transparent 70%)' }}
        />
        <div
          className="aurora-orb-b absolute top-1/4 -right-36 h-[580px] w-[580px] rounded-full opacity-40"
          style={{ background: 'radial-gradient(circle, rgba(14,165,233,0.55) 0%, rgba(14,165,233,0.12) 40%, transparent 70%)' }}
        />
        <div
          className="aurora-orb-c absolute -bottom-36 left-1/4 h-[520px] w-[520px] rounded-full opacity-35"
          style={{ background: 'radial-gradient(circle, rgba(245,158,11,0.48) 0%, rgba(245,158,11,0.1) 40%, transparent 70%)' }}
        />
      </div>
    );
  }

  if (variant === 'portal') {
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#070B14]">
        <div
          className="aurora-orb-a absolute -top-40 left-0 h-[620px] w-[620px] rounded-full opacity-30"
          style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.45) 0%, rgba(16,185,129,0.1) 42%, transparent 70%)' }}
        />
        <div
          className="aurora-orb-b absolute top-1/4 -right-24 h-[640px] w-[640px] rounded-full opacity-30"
          style={{ background: 'radial-gradient(circle, rgba(37,99,235,0.48) 0%, rgba(37,99,235,0.1) 42%, transparent 70%)' }}
        />
        <div
          className="aurora-orb-c absolute -bottom-32 left-1/3 h-[540px] w-[540px] rounded-full opacity-22"
          style={{ background: 'radial-gradient(circle, rgba(245,158,11,0.36) 0%, rgba(245,158,11,0.08) 42%, transparent 70%)' }}
        />
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#070B14]">
      <div className="bg-mesh-grid absolute inset-0 opacity-45" />
      <div
        className="aurora-orb-a absolute -top-52 -left-40 h-[780px] w-[780px] rounded-full opacity-38"
        style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.5) 0%, rgba(16,185,129,0.12) 40%, transparent 68%)' }}
      />
      <div
        className="aurora-orb-b absolute top-8 -right-48 h-[820px] w-[820px] rounded-full opacity-38"
        style={{ background: 'radial-gradient(circle, rgba(59,130,246,0.5) 0%, rgba(59,130,246,0.12) 40%, transparent 68%)' }}
      />
      <div
        className="aurora-orb-c absolute bottom-[-220px] left-[24%] h-[720px] w-[720px] rounded-full opacity-28"
        style={{ background: 'radial-gradient(circle, rgba(245,158,11,0.42) 0%, rgba(245,158,11,0.09) 42%, transparent 68%)' }}
      />
    </div>
  );
}
