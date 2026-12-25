import { useMemo } from 'react';
import { Lantern } from './SakuraFx';

const LIGHT_SPACING = 8;
const LIGHT_START_OFFSET = -10; // leaves room for the name above the welcome area

/** Ceiling decorations of one corridor segment: rows of swinging paper lanterns. */
const CorridorDecorations = ({ segmentLength = 80, zOffset = 0, corridorHeight = 3.5, zClip = 100000 }) => {
    const ceilingY = corridorHeight / 2;
    const lights = useMemo(() => {
        const items = [];
        // stop short of the closed gate at the end of the segment
        for (let z = zOffset + LIGHT_START_OFFSET; z > zOffset - Math.min(62, segmentLength - 18); z -= LIGHT_SPACING) {
            items.push(z);
        }
        return items;
    }, [segmentLength, zOffset]);

    return (
        <group>
            {lights.filter((z) => z <= zClip).map((z) => (
                <group key={z}>
                    <Lantern position={[0, ceilingY - 0.14, z]} size={0.82} />
                    <Lantern position={[-1.35, ceilingY - 0.14, z - 4]} size={0.5} cord={0.12} />
                    <Lantern position={[1.35, ceilingY - 0.14, z - 4]} size={0.5} cord={0.12} />
                </group>
            ))}
        </group>
    );
};

export default CorridorDecorations;
