import { useMemo } from 'react';
import { build } from './guideBody';
import { standIn } from './guideShape';

/**
 * Everything she is painted with, on shapes of a single triangle and never seen. Drawn once with the corridor behind the
 * still picture, it leaves nothing for the driver to finish when she comes: on a first visit that held the page up four
 * times for up to 0.13 s in front of the throne.
 */
const GuideRehearsal = () => {
    const { root } = useMemo(() => build(standIn()), []);
    return <group visible={false}><primitive object={root} /></group>;
};

export default GuideRehearsal;
