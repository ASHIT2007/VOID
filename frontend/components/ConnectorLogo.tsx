'use client';

import type { ServiceConnectorId } from '@void/shared/integrations.mjs';

interface LogoProps {
  size?: number;
  className?: string;
}

function SvgMark({ size = 18, className = '', children, viewBox = '0 0 24 24' }: LogoProps & { children: React.ReactNode; viewBox?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={viewBox}
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {children}
    </svg>
  );
}

export function ConnectorLogo({
  connectorId,
  size = 18,
  className = '',
}: {
  connectorId: ServiceConnectorId | string;
  size?: number;
  className?: string;
}) {
  switch (connectorId) {
    case 'github':
      return (
        <SvgMark size={size} className={className}>
          <path
            fill="currentColor"
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12 2C6.475 2 2 6.588 2 12.253c0 4.53 2.863 8.37 6.837 9.726.5.095.683-.222.683-.494 0-.244-.01-1.052-.014-1.91-2.782.619-3.369-1.21-3.369-1.21-.455-1.182-1.11-1.497-1.11-1.497-.908-.637.069-.624.069-.624 1.004.073 1.533 1.057 1.533 1.057.892 1.568 2.341 1.115 2.91.852.09-.662.35-1.115.636-1.371-2.221-.26-4.556-1.139-4.556-5.067 0-1.12.39-2.035 1.03-2.752-.103-.26-.446-1.304.098-2.716 0 0 .84-.276 2.75 1.051A9.38 9.38 0 0 1 12 6.96c.85.004 1.705.118 2.504.345 1.909-1.327 2.747-1.051 2.747-1.051.546 1.412.203 2.456.1 2.716.641.717 1.028 1.632 1.028 2.752 0 3.938-2.339 4.804-4.566 5.059.359.317.679.942.679 1.898 0 1.37-.012 2.474-.012 2.811 0 .274.18.594.688.493C19.138 20.62 22 16.78 22 12.253 22 6.588 17.522 2 12 2Z"
          />
        </SvgMark>
      );

    case 'notion':
      return (
        <SvgMark size={size} className={className}>
          <path
            d="M4.5 5.2 15.8 4.2l3.7 2.4v12.2l-11.3 1-3.7-2.4V5.2Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M9.5 16.2V8.8l5 7.2V8.6"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </SvgMark>
      );

    case 'slack':
      return (
        <SvgMark size={size} className={className}>
          <path d="M9.5 3.5a1.5 1.5 0 0 1 1.5 1.5v4.5H9.5a1.5 1.5 0 0 1 0-3h0V5a1.5 1.5 0 0 1 0-1.5Z" fill="currentColor" />
          <path d="M14.5 9.5A1.5 1.5 0 0 1 16 11v0a1.5 1.5 0 0 1-1.5 1.5H13V9.5h1.5Zm4.5 0a1.5 1.5 0 0 1 0 3H14.5V11A1.5 1.5 0 0 1 16 9.5h3Z" fill="currentColor" />
          <path d="M14.5 20.5A1.5 1.5 0 0 1 13 19v-4.5h1.5a1.5 1.5 0 0 1 0 3h0V19a1.5 1.5 0 0 1 0 1.5Z" fill="currentColor" />
          <path d="M9.5 14.5A1.5 1.5 0 0 1 8 13v0a1.5 1.5 0 0 1 1.5-1.5H11v3H9.5Zm-4.5 0a1.5 1.5 0 0 1 0-3h4.5V13A1.5 1.5 0 0 1 8 14.5H5Z" fill="currentColor" />
          <rect x="6" y="4.5" width="3" height="6" rx="1.5" fill="currentColor" opacity="0.7" />
          <rect x="13.5" y="4.5" width="6" height="3" rx="1.5" fill="currentColor" opacity="0.7" />
          <rect x="15" y="13.5" width="3" height="6" rx="1.5" fill="currentColor" opacity="0.7" />
          <rect x="4.5" y="16.5" width="6" height="3" rx="1.5" fill="currentColor" opacity="0.7" />
        </SvgMark>
      );

    case 'google_workspace':
      return (
        <SvgMark size={size} className={className}>
          <path
            d="M20.2 12.2c0-.6-.1-1.2-.2-1.7H12v3.3h4.6a4 4 0 0 1-1.7 2.6v2.1h2.8c1.6-1.5 2.5-3.7 2.5-6.3Z"
            fill="currentColor"
          />
          <path
            d="M12 20.5c2.3 0 4.2-.8 5.6-2l-2.8-2.1c-.8.5-1.7.8-2.8.8-2.2 0-4-1.5-4.7-3.5H4.4v2.2A8.5 8.5 0 0 0 12 20.5Z"
            fill="currentColor"
            opacity="0.82"
          />
          <path
            d="M7.3 13.7A5.1 5.1 0 0 1 7 12c0-.6.1-1.2.3-1.7V8.1H4.4A8.5 8.5 0 0 0 3.5 12c0 1.4.3 2.7.9 3.9l2.9-2.2Z"
            fill="currentColor"
            opacity="0.65"
          />
          <path
            d="M12 6.8c1.2 0 2.4.4 3.2 1.3l2.4-2.4A8.4 8.4 0 0 0 12 3.5a8.5 8.5 0 0 0-7.6 4.6l2.9 2.2c.7-2 2.5-3.5 4.7-3.5Z"
            fill="currentColor"
            opacity="0.9"
          />
        </SvgMark>
      );

    case 'linear':
      return (
        <SvgMark size={size} className={className}>
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
          <path d="M5.5 14.5 14.5 5.5M8 17l9-9M11.5 19l7.5-7.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </SvgMark>
      );

    case 'supabase':
      return (
        <SvgMark size={size} className={className}>
          <path d="M13 3.5 5.5 13.5h6.2l-.7 7 7.5-10h-6.2l.7-7Z" fill="currentColor" />
        </SvgMark>
      );

    default:
      return (
        <SvgMark size={size} className={className}>
          <circle cx="7" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.7" />
          <circle cx="17" cy="7" r="2.5" stroke="currentColor" strokeWidth="1.7" />
          <circle cx="17" cy="17" r="2.5" stroke="currentColor" strokeWidth="1.7" />
          <path d="M9.3 10.9 14.7 8.1M9.3 13.1l5.4 2.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </SvgMark>
      );
  }
}

export function McpServerLogo({
  name = '',
  endpointUrl = '',
  size = 18,
  className = '',
}: {
  name?: string;
  endpointUrl?: string;
  size?: number;
  className?: string;
}) {
  const hay = `${name} ${endpointUrl}`.toLowerCase();
  const matched =
    hay.includes('github') ? 'github'
    : hay.includes('notion') ? 'notion'
    : hay.includes('slack') ? 'slack'
    : hay.includes('linear') ? 'linear'
    : hay.includes('supabase') ? 'supabase'
    : hay.includes('google') ? 'google_workspace'
    : 'mcp';
  return <ConnectorLogo connectorId={matched} size={size} className={className} />;
}
