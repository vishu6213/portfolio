import { useEffect, useMemo } from 'react';
import { shadedBox } from './timberShapes';

/** Use it inside a mesh, with a material that has `vertexColors`. */
export const ShadedBox = ({ args, colors, apart }) => {
    const key = JSON.stringify([args, colors, apart]);
    const geometry = useMemo(() => shadedBox(...JSON.parse(key).map((value) => value ?? undefined)), [key]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    return <primitive object={geometry} attach="geometry" />;
};
