import { lazy } from 'react';

/**
 * The rooms behind the doors. A room is built and handed to the GPU behind its closed door, on the first visit: that work
 * stops the picture for moments, which shows while the visitor walks but not while they stand still in front of a door.
 */
export const GalleryRoom = lazy(() => import('../rooms/Gallery/GalleryRoom'));
export const AboutRoom = lazy(() => import('../rooms/About/AboutRoom'));
export const ContactRoom = lazy(() => import('../rooms/Contact/ContactRoom'));

/** Rooms that are on the GPU already. */
export const warmed = new Set();

/** The door is taking longer than a moment (DoorHint.jsx says so). */
export const doorWaits = (waits) => window.dispatchEvent(new CustomEvent('door-waits', { detail: waits }));
