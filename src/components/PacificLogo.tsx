import React from 'react';
import { BUILDING_PHOTOS } from '../data/seedData';

interface PacificLogoProps {
  alt?: string;
  size?: 'header' | 'footer' | 'card';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PacificLogoProps['size']>, string> = {
  // Logo PNG is 1211x1205 with artwork spanning rows 411..762 (29.2% of image height).
  // Container heights keep generous vertical clearance above and below the artwork so
  // neither the top arch nor the bottom wordmark is clipped.
  header: 'h-14 w-[132px] sm:w-[144px]',
  footer: 'h-[68px] w-44',
  card: 'h-14 w-36',
};

export const PacificLogo: React.FC<PacificLogoProps> = ({
  alt = 'The Pacific Building',
  size = 'header',
  className = '',
}) => {
  return (
    <span
      className={`relative overflow-hidden flex items-center shrink-0 ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={BUILDING_PHOTOS.logoLight}
        alt={alt}
        className="w-full h-auto shrink-0 select-none translate-y-[1px] dark:hidden"
      />
      <img
        src={BUILDING_PHOTOS.logoDark}
        alt={alt}
        className="w-full h-auto shrink-0 select-none translate-y-[1px] hidden dark:block"
      />
    </span>
  );
};
