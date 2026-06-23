/**
 * CountryFlag component that renders actual flag images instead of emoji
 * (Windows doesn't render flag emoji as images, showing two-letter codes instead).
 * Uses flagcdn.com CDN for flag images.
 */
export default function CountryFlag({
  code,
  size = 16,
  className = '',
  title,
}: {
  code: string;
  size?: number;
  className?: string;
  title?: string;
}) {
  const lowerCode = code.toLowerCase();
  return (
    <img
      src={`https://flagcdn.com/w40/${lowerCode}.png`}
      srcSet={`https://flagcdn.com/w80/${lowerCode}.png 2x`}
      alt={title || code}
      title={title || code}
      width={size}
      height={Math.round(size * 0.75)}
      className={`inline-block object-contain ${className}`}
      style={{ verticalAlign: 'middle' }}
      loading="lazy"
      onError={(e) => {
        // Fallback: hide broken image
        (e.target as HTMLImageElement).style.display = 'none';
      }}
    />
  );
}
