import { STOPS } from '../sky/flight';
import SkyTitle from '../sky/SkyTitle';
import { useStop } from './useStop';

const LINES = ['Crafting digital experiences', 'that push creative boundaries'];
const still = () => {};

/** The name, written in the sky. The balloons around it live in world/Fleet.jsx. */
const Intro = ({ flight }) => {
    const { group, title } = useStop(flight, STOPS.intro, still, 0.66);
    return (
        <group ref={group}>
            <SkyTitle flight={flight} title="Vishvajeet Tiwari" lines={LINES} width={27} position={[0, 9.7, -1]} show={title} />
        </group>
    );
};

export default Intro;
