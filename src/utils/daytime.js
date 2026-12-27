/**
 * The time of day in the garden, by the visitor's own clock: 'morning', 'day', 'evening' or 'night'.
 * index.html works it out first, because its still picture has to match; it stays the same for the whole visit.
 * Add ?time=night to the address to see another one.
 */
export const DAYTIME = document.documentElement.dataset.daytime || 'day';

/** One value for each time of day; `day` serves the times that are not named. */
export const byDaytime = (values) => values[DAYTIME] ?? values.day;
