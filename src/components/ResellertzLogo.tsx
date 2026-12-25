interface ResellertzLogoProps {
  size?: number;
}

export function ResellertzLogo({ size = 34 }: ResellertzLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Top face - Tanzanian Green */}
      <path d="M20 3L35 11.5L20 20L5 11.5L20 3Z" fill="#1EB53A" />
      {/* Left face - Tanzanian Black with Gold accent */}
      <path d="M5 11.5L20 20V37L5 28.5V11.5Z" fill="#0F172A" />
      <path d="M5 19.5L20 28V31L5 22.5V19.5Z" fill="#FCD116" />
      {/* Right face - Tanzanian Blue */}
      <path d="M35 11.5L20 20V37L35 28.5V11.5Z" fill="#00A3DD" />
      {/* Inner node highlight */}
      <circle cx="20" cy="20" r="3.2" fill="#FFFFFF" />
    </svg>
  );
}
