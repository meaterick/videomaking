import { V3 } from "../lib/anim";

// Apartment floor plan (metres). Floor at y = 0, back wall at z = BACK.
// Living room on the left (-x), kitchen on the right (+x), balcony windows in front (+z).
export const ROOM = { x0: -4.6, x1: 4.2, z0: -2.7, z1: 2.9, h: 2.4 };
export const BACK = ROOM.z0;

export const BEDROOM_DOOR = { x0: -4.15, x1: -3.25, h: 2.05 }; // opening in the back wall, hinge at x0

export const TV_UNIT = { x0: -2.75, x1: -0.75, d: 0.42, h: 0.42 };
export const SOFA = { x0: -3.0, x1: -0.9, z: 1.45 }; // faces the TV (-z)
export const COFFEE = { x0: -2.45, x1: -1.25, z0: -0.05, z1: 0.55 };
export const RUG = { x0: -3.2, x1: -0.55, z0: -0.75, z1: 1.0 };
export const PLANT: V3 = [0.25, 0, 2.35];

export const COUNTER = { x0: 0.75, x1: 2.72, d: 0.62, h: 0.9 };
export const FRIDGE = { x0: 2.8, x1: 3.7, z0: BACK, d: 0.75, h: 1.86, doorY0: 0.78 };
export const FRIDGE_FRONT = FRIDGE.z0 + FRIDGE.d; // z of the door plane
export const FRIDGE_CX = (FRIDGE.x0 + FRIDGE.x1) / 2;
export const HINGE: V3 = [FRIDGE.x1 - 0.02, 0, FRIDGE_FRONT + 0.02]; // door hinge (right edge)
export const DOOR_W = FRIDGE.x1 - FRIDGE.x0 - 0.02;

/** Glass shelves inside the main compartment (y). The upper one is half depth, at the back. */
export const SHELVES = [1.05, 1.56];
export const HALF_SHELF_Z = -2.36;

export const LEGO: V3 = [0.0, 0, -1.49]; // where the 8th tiptoe step lands
/** Sticky note on the fridge door (door-local x from the hinge, y). */
export const NOTE_LOCAL = { x: -0.64, y: 1.52 };

/** The documentary crew's hidden camera, tucked into the living-room plant. */
export const CAM_HIDDEN: V3 = [0.32, 1.28, 2.28];
