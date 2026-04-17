import React from 'react';

export default function Logo({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <div className={`${className} relative overflow-hidden rounded-[1.5rem] bg-gradient-to-br from-[#8E44AD] via-[#6C5CE7] to-[#3498DB] shadow-2xl flex items-center justify-center p-[12%]`}>
      <svg viewBox="0 0 100 100" className="w-full h-full text-white fill-current">
        {/* Stylized Extra Thick Rounded L */}
        <path d="M25 20 
                 C25 12, 45 12, 45 20 
                 L45 55 
                 C45 65, 50 70, 60 70 
                 L70 70 
                 C82 70, 82 90, 70 90 
                 L40 90 
                 C25 90, 25 80, 25 70 
                 Z" />
        
        {/* The 4 Dots (Controller buttons) */}
        <circle cx="56" cy="77" r="3.5" />
        <circle cx="68" cy="77" r="3.5" />
        <circle cx="56" cy="85" r="3.5" />
        <circle cx="68" cy="85" r="3.5" />
      </svg>
    </div>
  );
}
