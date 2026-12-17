export const LOGO_SRC = '/refexone-logo.png';

export function Logo({ className = '' }: { className?: string }) {
  return <img className={`brand-logo ${className}`.trim()} src={LOGO_SRC} alt="Refex One" width={848} height={162} />;
}
