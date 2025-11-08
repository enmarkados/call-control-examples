import React from 'react';

interface VozenterLogoProps {
    width?: number;
    height?: number;
    className?: string;
    showText?: boolean;
}

export const VozenterLogo: React.FC<VozenterLogoProps> = ({
    width = 40,
    height = 40,
    className = ''
}) => {
    return (
        <div
            className={`flex items-center justify-center ${className}`}
            style={{ transition: 'transform 0.3s ease' }}
        >
            <img
                src="/img/image.png"
                alt="Vozenter Logo"
                width={width}
                height={height}
                style={{
                    objectFit: 'contain',
                    display: 'block'
                }}
            />
        </div>
    );
};

