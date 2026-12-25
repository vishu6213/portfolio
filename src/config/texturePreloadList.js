/**
 * Texture Preload List - ALL textures for the entire experience
 * Everything loads during the initial preloader for zero stutter when entering rooms.
 */

// Entrance scene textures
export const ENTRANCE_TEXTURES = [
    // Sakura garden entrance
    '/models/sakura-gate/paint.webp',
    '/models/sakura-gate/paint-normal.webp',
    '/models/sakura-gate/stone.webp',
    '/models/sakura-gate/stone-normal.webp',
    '/models/sakura-gate/blossom.webp',
    '/models/sakura-gate/wood.webp',
    '/models/sakura-gate/door_left.webp',
    '/models/sakura-gate/door_right.webp',
    // Core
    '/textures/paper-texture.webp',
    // Doors
    '/textures/doors/frame_sketch.webp',
    '/textures/doors/door_left_v2_sketch.webp',
    '/textures/doors/door_right_v2_sketch.webp',
    '/textures/doors/handle_left_sketch.webp',
    '/textures/doors/handle_right_sketch.webp',
    '/textures/doors/door_back_left_sketch.webp',
    '/textures/doors/pien.webp',
    // Environment
    '/textures/entrance/wall_bricks_2.webp',
    '/textures/entrance/stone-path.webp',
    '/textures/entrance/floor_paper.webp',
    '/textures/entrance/belka.webp',
    '/textures/entrance/sign.webp',
    // Characters/Objects
    '/textures/entrance/window_sketch.webp',
    '/textures/entrance/avatar_window.webp',
    '/textures/entrance/tree_sketch.webp',
    '/textures/entrance/mouse_hanging.webp',
    '/textures/entrance/pot_with_duck.webp',
    '/textures/entrance/bug_sketch.webp',
    '/textures/entrance/speech_bubble.webp',
    // Images
    '/images/ink-splash.webp',
];

// Corridor scene textures
export const CORRIDOR_TEXTURES = [
    // Walls/Floor/Ceiling
    '/textures/corridor/wall_texture.webp',
    // Corridor materials made from photographs
    '/textures/corridor/real/floor.webp',
    '/textures/corridor/real/ceiling.webp',
    '/textures/corridor/real/beam.webp',
    '/textures/corridor/real/plaster.webp',
    '/textures/corridor/real/bay.webp',
    '/textures/corridor/real/rail.webp',
    '/textures/corridor/real/art_phoenix.webp',
    '/textures/corridor/real/art_pine.webp',
    '/textures/corridor/real/art_dragon.webp',
    '/textures/corridor/real/sky.webp',
    '/textures/corridor/real/trees.webp',
    '/textures/corridor/real/branch.webp',
    '/textures/corridor/real/petal.webp',
    '/textures/corridor/real/hero_body_n.webp',
    '/textures/corridor/real/hero_jeans_n.webp',
    '/textures/corridor/real/hero_shadow.webp',
    // Japanese anime corridor
    '/textures/corridor/sakura/mural.webp',
    '/textures/corridor/sakura/mural_whale.webp',
    '/textures/corridor/sakura/mural_dragon.webp',
    '/textures/corridor/sakura/sky_clouds.webp',
    '/textures/corridor/sakura/sky_hills.webp',
    '/textures/corridor/sakura/hero_blink.webp',
    '/textures/corridor/sakura/hero_jeans.webp',
    '/textures/corridor/sakura/hero_tassel.webp',
    '/textures/corridor/sakura/crane.webp',
    '/textures/corridor/sakura/shaft.webp',
    '/textures/corridor/sakura/hero_body.webp',
    '/textures/corridor/sakura/floor.webp',
    '/textures/corridor/sakura/ceiling.webp',
    '/textures/corridor/sakura/gold.webp',
    '/textures/corridor/sakura/baseboard.webp',
    '/textures/corridor/sakura/doorwall.webp',
    '/textures/corridor/sakura/doorwall_left.webp',
    '/textures/corridor/sakura/lantern.webp',
    '/textures/corridor/sakura/glow.webp',
    '/textures/corridor/sakura/petal.webp',
    '/textures/corridor/sakura/door_frame.webp',
    '/textures/corridor/sakura/door_back.webp',
    '/textures/corridor/sakura/door_edge.webp',
    '/textures/corridor/sakura/handle.webp',
    '/textures/corridor/sakura/handle_glow.webp',
    '/textures/corridor/sakura/gate_left.webp',
    '/textures/corridor/sakura/gate_right.webp',
    '/textures/corridor/sakura/gate_frame.webp',
    '/textures/corridor/sakura/gate_top.webp',
    '/textures/corridor/sakura/gate_handle_left.webp',
    '/textures/corridor/sakura/gate_handle_right.webp',
    '/textures/corridor/sakura/door_gallery.webp',
    '/textures/corridor/sakura/door_gallery_glow.webp',
    '/textures/corridor/sakura/door_studio.webp',
    '/textures/corridor/sakura/door_studio_glow.webp',
    '/textures/corridor/sakura/door_about.webp',
    '/textures/corridor/sakura/door_about_glow.webp',
    '/textures/corridor/sakura/door_contact.webp',
    '/textures/corridor/sakura/door_contact_glow.webp',
    '/textures/corridor/kawalekpodlogi.webp',
    '/textures/corridor/floor_wood_tinted.webp',
    '/textures/corridor/texturadoprogow.webp',
    '/textures/corridor/ceiling_texture.webp',
    '/textures/corridor/ceiling_wood_panels.webp',
    '/textures/corridor/avatar_sketch.webp',
    // Double doors (end of corridor)
    // Single side doors
    '/textures/corridor/doors/ramkasingledoors.webp',
    // Signs
    // Decorations
    '/textures/corridor/decorations/paper_airplane.webp',
    // CorridorDecorations - frames, furniture, lamps
    '/textures/corridor/rysuneknaobraz1.webp',
    '/textures/corridor/rysuneknaobrazek3.webp',
    // DoorSection extras
];

// Standard HTML Image assets (preloaded via new Image() in App.jsx)
export const IMAGE_ASSETS = [
    '/images/avatar-thinking.webp',
    '/images/avatar-hero.webp',
    '/images/ink-splash.webp',
    '/images/map.webp',
    '/images/map_about_painted.webp',
    '/images/map_contact_painted.webp',
    '/images/map_gallery_painted.webp',
    '/images/map_studio_painted.webp',
    '/images/pin.webp',
    '/images/pin-slot.webp',
];

// Additional textures from App.jsx and avatar animations
export const UI_TEXTURES = [
    '/textures/corridor/avatar_anim/1.webp',
    '/textures/corridor/avatar_anim/2.webp',
    '/textures/corridor/avatar_anim/3.webp',
    '/textures/corridor/avatar_anim/4.webp',
    '/textures/corridor/avatar_anim/5.webp',
    '/textures/corridor/avatar_anim/6.webp',
    '/textures/corridor/avatar_anim/7.webp',
    '/textures/corridor/avatar_anim/8.webp',
    '/textures/corridor/avatar_anim/9.webp',
];

// ============================================
// ROOM TEXTURES - Preloaded for instant room entry
// ============================================

// Gallery Room textures (loaded via useTexture / drei)
// These are organized to handle conditional painted vs standard versions
export const GALLERY_TEXTURES_BASE = [
    '/textures/gallery/floor.webp',
    '/textures/gallery/railing.webp',
    '/textures/gallery/domki.webp',
    '/textures/gallery/miastotlo.webp',
    '/textures/gallery/bird_gray.webp',
    '/textures/gallery/klamerka.webp',
    '/textures/gallery/openliveproject.webp',
];

export const GALLERY_TEXTURES_VERSIONED = [
    // Project cards
    'monetuneprzod',
    'timberkittyprzod',
    'youngmultiprzod',
    'bioprzod',
    // Card back
    'tylkartki',
    'przyciskdotylukartki',
    // Tech stack logos
    'csslogo',
    'elementorlogo',
    'firebaselogo',
    'htmllogo',
    'jslogo',
    'netlifylogo',
    'phplogo',
    'reactlogo',
    'tailwindlogo',
    'wordpresslogo',
];

export const GALLERY_TEXTURES = [
    ...GALLERY_TEXTURES_BASE,
    ...GALLERY_TEXTURES_VERSIONED.flatMap(name => [
        `/textures/gallery/${name}.webp`,
        name === 'csslogo' ? `/textures/gallery/css3logo_painted.webp` : `/textures/gallery/${name}_painted.webp`
    ])
];

// Contact Room textures (loaded via useTexture / drei); it shares its art with the garden and the corridor
export const CONTACT_TEXTURES = {
    paint: '/models/sakura-gate/paint.webp',
    stone: '/models/sakura-gate/stone.webp',
    wood: '/models/sakura-gate/wood.webp',
    blossom: '/models/sakura-gate/blossom.webp',
    floor: '/textures/corridor/sakura/floor.webp',
    lantern: '/textures/corridor/sakura/lantern.webp',
    crane: '/textures/corridor/sakura/crane.webp',
    clouds: '/textures/corridor/sakura/sky_clouds.webp',
    noise: '/textures/about/sky/noise.webp',
    waves: '/textures/about/sky/waves.webp',
};

// About Room: the noise that moves wind, water and high clouds (the clouds themselves are computed)
export const ABOUT_TEXTURES = ['/textures/about/sky/noise.webp'];
// ... and its mountains, made by scripts/bake-sky-mountains.py
export const ABOUT_MOUNTAINS = {
    pictures: ['/textures/about/sky/mountains.webp', '/textures/about/sky/mountains_relief.webp', '/textures/about/sky/waves.webp', '/textures/about/sky/rock.webp'],
    shapes: ['/textures/about/sky/mountains.bin', '/textures/about/sky/mountain_trees.bin'],
    streams: '/textures/about/sky/mountain_streams.json',
};

// Studio Room textures (loaded via useLoader(TextureLoader))
export const STUDIO_TEXTURES = [
    // Monitor (blog)
    '/textures/studio/monitor_front.webp',
    '/textures/studio/monitor_front_painted.webp',
    '/textures/studio/monitor_back.webp',
    '/textures/studio/monitor_back_painted.webp',
    '/textures/studio/monitor_top.webp',
    '/textures/studio/monitor_top_painted.webp',
    '/textures/studio/monitor_bottom.webp',
    '/textures/studio/monitor_bottom_painted.webp',
    '/textures/studio/monitor_left.webp',
    '/textures/studio/monitor_left_painted.webp',
    '/textures/studio/monitor_right.webp',
    '/textures/studio/monitor_right_painted.webp',
    // TV (youtube)
    '/textures/studio/tv_front.webp',
    '/textures/studio/tv_front_painted.webp',
    '/textures/studio/tv_back.webp',
    '/textures/studio/tv_back_painted.webp',
    '/textures/studio/tv_top.webp',
    '/textures/studio/tv_top_painted.webp',
    '/textures/studio/tv_bottom.webp',
    '/textures/studio/tv_bottom_painted.webp',
    '/textures/studio/tv_side.webp',
    '/textures/studio/tv_side_painted.webp',
    // Phone (tiktok)
    '/textures/studio/phone_front.webp',
    '/textures/studio/phone_front_painted.webp',
    '/textures/studio/phone_back.webp',
    '/textures/studio/phone_back_painted.webp',
    '/textures/studio/phone_side.webp',
    '/textures/studio/phone_side_painted.webp',
    // Custom content front textures
    '/textures/studio/monitorfront_postnafbdoublewinner.webp',
    '/textures/studio/monitorfront_postnafbdoublewinner_painted.webp',
    '/textures/studio/phonefront_followmeontiktok.webp',
    '/textures/studio/phonefront_followmeontiktok_painted.webp',
    '/textures/studio/tvfront_filmikedytowaniezdjec.webp',
    '/textures/studio/tvfront_filmikedytowaniezdjec_painted.webp',
    '/textures/studio/tvfront_filmikprojektdlamultiego.webp',
    '/textures/studio/tvfront_filmikprojektdlamultiego_painted.webp',
];

// ============================================
// COMBINED EXPORTS
// ============================================

// Textures loaded via useTexture (drei) - entrance, corridor, UI, gallery, contact
export const PRELOAD_ALL = [
    ...ENTRANCE_TEXTURES,
    ...CORRIDOR_TEXTURES,
    ...UI_TEXTURES,
    ...GALLERY_TEXTURES,
    ...Object.values(CONTACT_TEXTURES),
    ...IMAGE_ASSETS,
];


// Textures loaded via useLoader(TextureLoader) - about, studio
export const PRELOAD_LOADER = [
    ...ABOUT_TEXTURES,
    ...ABOUT_MOUNTAINS.pictures,
    ...STUDIO_TEXTURES,
];

/**
 * Filters the preload list based on whether the device supports hover (desktop) 
 * or is a touch-only device (mobile/tablet).
 * @param {string[]} list The list of texture paths to filter
 * @param {boolean} usePainted Whether to prioritize _painted versions
 * @returns {string[]} The filtered list
 */
export const filterTexturesByDevice = (list, usePainted) => {
    // 1. Identify all paths that have a _painted version available
    const paintedVersions = new Set(list.filter(p => p.includes('_painted.webp')));

    // Also include the special css3logo case
    const hasCss3Painted = list.some(p => p.includes('css3logo_painted.webp'));

    return list.filter(path => {
        const isPainted = path.includes('_painted.webp');
        const isCss3 = path.includes('css3logo_painted.webp');

        // Find the "standard" version for this path if it's a painted one
        let standardVersion = null;
        if (isPainted) {
            standardVersion = path.replace('_painted.webp', '.webp');
        } else if (isCss3) {
            standardVersion = path.replace('css3logo_painted.webp', 'csslogo.webp');
        } else {
            // Check if this standard path HAS a painted version in the list
            const pVersion = path.replace('.webp', '_painted.webp');
            const css3Version = path.replace('csslogo.webp', 'css3logo_painted.webp');
            if (list.includes(pVersion) || (path.includes('csslogo.webp') && hasCss3Painted)) {
                // Return true to keep the standard version! Both desktop and mobile need it.
                return true;
            }
            // If it doesn't have a painted version, it's a static texture (always keep)
            return true;
        }

        // It's a painted version
        return usePainted;
    });
};
